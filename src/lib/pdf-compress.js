// Real PDF compression: re-encode embedded images (downscale + JPEG), deflate
// uncompressed streams, and save with object streams. Text and vector graphics
// are untouched, so they stay sharp and selectable.
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray, PDFDict, PDFBool } from 'pdf-lib';

export const LEVELS = {
  light: { label: 'Light', note: 'Best quality, smaller savings', maxDim: 2400, quality: 0.82 },
  recommended: { label: 'Recommended', note: 'Good quality, good savings', maxDim: 1800, quality: 0.7 },
  strong: { label: 'Strong', note: 'Smallest file, lower image quality', maxDim: 1280, quality: 0.55 },
};

const N = (s) => PDFName.of(s);
const MIN_IMAGE_BYTES = 20 * 1024; // smaller images are not worth re-encoding

/** Reverse PNG predictors (PDF /Predictor 10-15) on decoded rows. */
export function unpredictPng(data, colors, bpc, columns) {
  const bpp = Math.max(1, (colors * bpc) >> 3);
  const rowLen = Math.ceil((colors * bpc * columns) / 8);
  const rows = Math.floor(data.length / (rowLen + 1));
  const out = new Uint8Array(rowLen * rows);
  for (let r = 0; r < rows; r++) {
    const type = data[r * (rowLen + 1)];
    const src = r * (rowLen + 1) + 1;
    const dst = r * rowLen;
    const prev = dst - rowLen;
    for (let i = 0; i < rowLen; i++) {
      const x = data[src + i];
      const a = i >= bpp ? out[dst + i - bpp] : 0;
      const b = r > 0 ? out[prev + i] : 0;
      const c = r > 0 && i >= bpp ? out[prev + i - bpp] : 0;
      let v;
      switch (type) {
        case 0: v = x; break;
        case 1: v = x + a; break;
        case 2: v = x + b; break;
        case 3: v = x + ((a + b) >> 1); break;
        case 4: { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); break; }
        default: throw new Error(`Unknown PNG predictor ${type}`);
      }
      out[dst + i] = v & 0xff;
    }
  }
  return out;
}

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function filters(dict) {
  const f = dict.lookup(N('Filter'));
  if (!f) return [];
  if (f instanceof PDFName) return [f.asString()];
  if (f instanceof PDFArray) return f.asArray().map((x) => dict.context.lookup(x)).map((x) => (x instanceof PDFName ? x.asString() : '?'));
  return ['?'];
}

/** Number of colour components for colour spaces we can safely convert, else 0. */
function components(dict) {
  const cs = dict.lookup(N('ColorSpace'));
  if (cs instanceof PDFName) return { '/DeviceRGB': 3, '/DeviceGray': 1, '/CalRGB': 3, '/CalGray': 1 }[cs.asString()] || 0;
  if (cs instanceof PDFArray) {
    const kind = dict.context.lookup(cs.get(0));
    const name = kind instanceof PDFName ? kind.asString() : '';
    if (name === '/ICCBased') {
      const icc = dict.context.lookup(cs.get(1));
      const n = icc?.dict?.lookup(N('N'));
      return n instanceof PDFNumber && (n.asNumber() === 3 || n.asNumber() === 1) ? n.asNumber() : 0;
    }
    if (name === '/CalRGB') return 3;
    if (name === '/CalGray') return 1;
  }
  return 0; // CMYK, Indexed, Lab, Separation, DeviceN: leave alone
}

const num = (dict, key) => { const v = dict.lookup(N(key)); return v instanceof PDFNumber ? v.asNumber() : undefined; };

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
async function toJpeg(canvas, quality) {
  const blob = canvas.convertToBlob
    ? await canvas.convertToBlob({ type: 'image/jpeg', quality })
    : await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('JPEG encode failed'))), 'image/jpeg', quality));
  return new Uint8Array(await blob.arrayBuffer());
}

/** Decode one image XObject into something drawable, or return a skip reason. */
async function decodeImage(stream) {
  const d = stream.dict;
  if (d.lookup(N('ImageMask')) === PDFBool.True) return { skip: 'mask' };
  if (d.lookup(N('Mask'))) return { skip: 'colour-key mask' };
  if (d.lookup(N('Decode'))) return { skip: 'custom decode' };
  if (num(d, 'BitsPerComponent') !== 8) return { skip: 'not 8-bit' };
  const comps = components(d);
  if (!comps) return { skip: 'colour space (CMYK/indexed/other)' };
  const w = num(d, 'Width'), h = num(d, 'Height');
  if (!w || !h) return { skip: 'no size' };
  const f = filters(d);

  if (f.length === 1 && f[0] === '/DCTDecode') {
    const bmp = await createImageBitmap(new Blob([stream.contents], { type: 'image/jpeg' }), { imageOrientation: 'none', colorSpaceConversion: 'none' });
    return { source: bmp, w: bmp.width, h: bmp.height };
  }
  if (f.length === 1 && f[0] === '/FlateDecode') {
    let raw = await inflate(stream.contents);
    const parms = d.lookup(N('DecodeParms'));
    const predictor = parms instanceof PDFDict ? num(parms, 'Predictor') || 1 : 1;
    if (predictor >= 10) raw = unpredictPng(raw, comps, 8, w);
    else if (predictor !== 1) return { skip: 'TIFF predictor' };
    if (raw.length < w * h * comps) return { skip: 'truncated data' };
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0, j = 0; i < w * h; i++, j += comps) {
      const o = i * 4;
      if (comps === 3) { rgba[o] = raw[j]; rgba[o + 1] = raw[j + 1]; rgba[o + 2] = raw[j + 2]; }
      else rgba[o] = rgba[o + 1] = rgba[o + 2] = raw[j];
      rgba[o + 3] = 255;
    }
    return { source: new ImageData(rgba, w, h), w, h, isData: true };
  }
  return { skip: `filter ${f.join('+') || 'none'}` };
}

/**
 * @param {ArrayBuffer|Uint8Array} input
 * @param {{level?: keyof LEVELS, stripMetadata?: boolean, onProgress?: (done: number, total: number) => void}} opts
 */
export async function compressPdf(input, { level = 'recommended', stripMetadata = true, onProgress } = {}) {
  const { maxDim, quality } = LEVELS[level];
  const doc = await PDFDocument.load(input, { updateMetadata: false });
  const ctx = doc.context;
  const stats = { images: 0, recompressed: 0, skipped: {}, imageBytesBefore: 0, imageBytesAfter: 0, streamsDeflated: 0 };
  const skip = (why) => { stats.skipped[why] = (stats.skipped[why] || 0) + 1; };

  const entries = ctx.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream);
  const images = entries.filter(([, o]) => o.dict.lookup(N('Subtype')) === N('Image'));
  stats.images = images.length;

  let done = 0;
  for (const [ref, stream] of images) {
    onProgress?.(done++, images.length);
    const before = stream.contents.length;
    if (before < MIN_IMAGE_BYTES) { skip('already small'); continue; }
    let img;
    try { img = await decodeImage(stream); } catch { skip('could not decode'); continue; }
    if (img.skip) { skip(img.skip); continue; }

    const scale = Math.min(1, maxDim / Math.max(img.w, img.h));
    const w = Math.max(1, Math.round(img.w * scale)), h = Math.max(1, Math.round(img.h * scale));
    const canvas = makeCanvas(w, h);
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = 'high';
    if (img.isData) {
      const full = makeCanvas(img.w, img.h);
      full.getContext('2d').putImageData(img.source, 0, 0);
      g.drawImage(full, 0, 0, w, h);
    } else {
      g.drawImage(img.source, 0, 0, w, h);
      img.source.close?.();
    }
    const jpeg = await toJpeg(canvas, quality);
    if (jpeg.length >= before * 0.95) { skip('no gain'); continue; }

    const d = stream.dict;
    const nd = ctx.obj({ Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
    for (const keep of ['SMask', 'Intent', 'Interpolate', 'Metadata', 'OC']) {
      const v = d.get(N(keep));
      if (v) nd.set(N(keep), v);
    }
    ctx.assign(ref, PDFRawStream.of(nd, jpeg));
    stats.recompressed++;
    stats.imageBytesBefore += before;
    stats.imageBytesAfter += jpeg.length;
    // Let the page repaint between images on big files.
    await new Promise((r) => setTimeout(r, 0));
  }
  onProgress?.(images.length, images.length);

  // Deflate streams that were stored uncompressed (common in some generators).
  for (const [ref, stream] of entries) {
    const d = stream.dict;
    if (d.lookup(N('Subtype')) === N('Image') || d.lookup(N('Filter')) || stream.contents.length < 1024) continue;
    if (d.lookup(N('Type')) === N('Metadata')) continue;
    const packed = await deflate(stream.contents);
    if (packed.length < stream.contents.length * 0.9) {
      const nd = PDFDict.fromMapWithContext(new Map(d.entries()), ctx);
      nd.set(N('Filter'), N('FlateDecode'));
      nd.delete(N('DecodeParms'));
      ctx.assign(ref, PDFRawStream.of(nd, packed));
      stats.streamsDeflated++;
    }
  }

  if (stripMetadata) {
    doc.setTitle(''); doc.setAuthor(''); doc.setSubject(''); doc.setKeywords([]);
    doc.setProducer(''); doc.setCreator('');
    doc.catalog.delete(N('Metadata'));
  }
  const bytes = await doc.save({ useObjectStreams: true });
  return { bytes, stats };
}
