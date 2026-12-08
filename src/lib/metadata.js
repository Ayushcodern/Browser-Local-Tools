// Lossless metadata stripping for JPEG, PNG and WebP. Pixel data is copied byte-for-byte.
// Pure functions on Uint8Array so they can be tested outside the browser.

const ascii = (b, start, len) => String.fromCharCode(...b.subarray(start, start + len));

// ---------- EXIF summary ----------
/** Read a few privacy-relevant fields from a TIFF/EXIF block. */
export function readExif(tiff) {
  const out = { orientation: 1, make: '', model: '', date: '', gps: false };
  if (tiff.length < 8) return out;
  const le = tiff[0] === 0x49; // 'II'
  const dv = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const u16 = (o) => dv.getUint16(o, le);
  const u32 = (o) => dv.getUint32(o, le);
  const str = (entry) => {
    const count = u32(entry + 4);
    const off = count <= 4 ? entry + 8 : u32(entry + 8);
    if (off + count > tiff.length) return '';
    return ascii(tiff, off, count).replace(/\0+$/, '').trim();
  };
  const walk = (ifd, fn) => {
    if (ifd + 2 > tiff.length) return;
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (e + 12 > tiff.length) return;
      fn(u16(e), e);
    }
  };
  try {
    walk(u32(4), (tag, e) => {
      if (tag === 0x0112) out.orientation = u16(e + 8);
      else if (tag === 0x010f) out.make = str(e);
      else if (tag === 0x0110) out.model = str(e);
      else if (tag === 0x0132 && !out.date) out.date = str(e);
      else if (tag === 0x8825) out.gps = true;
      else if (tag === 0x8769) walk(u32(e + 8), (t2, e2) => { if (t2 === 0x9003) out.date = str(e2); });
    });
  } catch { /* malformed EXIF: report what we have */ }
  return out;
}

/** Minimal EXIF APP1 that only keeps orientation, so photos stay upright. */
function orientationApp1(orientation) {
  const seg = new Uint8Array(36);
  seg.set([0xff, 0xe1, 0x00, 0x22]); // APP1, length 34
  seg.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 4); // "Exif\0\0"
  seg.set([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08], 10); // MM, 42, IFD0 at 8
  seg.set([0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation & 0xff, 0x00, 0x00], 18);
  seg.set([0x00, 0x00, 0x00, 0x00], 32); // no next IFD
  return seg;
}

// ---------- JPEG ----------
const JPEG_DROP = new Set([0xe1, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xeb, 0xec, 0xed, 0xef, 0xfe]);
const JPEG_NAMES = { 0xe1: 'EXIF / XMP', 0xed: 'IPTC / Photoshop', 0xfe: 'Comment' };

export function stripJpeg(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Not a JPEG file');
  const parts = [bytes.subarray(0, 2)];
  const removed = [];
  let info = null;
  let i = 2;
  let insertAt = 1; // index in parts after APP0/JFIF
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) throw new Error('Damaged JPEG structure');
    let m = bytes[i + 1];
    while (m === 0xff) { i++; m = bytes[i + 1]; } // fill bytes
    if (m === 0xda || m === 0xd9) { parts.push(bytes.subarray(i)); break; } // start of scan: copy rest verbatim
    if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { parts.push(bytes.subarray(i, i + 2)); i += 2; continue; }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    const end = i + 2 + len;
    if (len < 2 || end > bytes.length) throw new Error('Damaged JPEG segment');
    const seg = bytes.subarray(i, end);
    if (JPEG_DROP.has(m)) {
      if (m === 0xe1 && ascii(bytes, i + 4, 6) === 'Exif\0\0') info = readExif(bytes.subarray(i + 10, end));
      removed.push(JPEG_NAMES[m] || `APP${m - 0xe0}`);
    } else {
      parts.push(seg);
      if (m === 0xe0) insertAt = parts.length;
    }
    i = end;
  }
  const orientation = info?.orientation || 1;
  if (orientation > 1 && orientation <= 8) parts.splice(insertAt, 0, orientationApp1(orientation));
  return { bytes: concat(parts), removed: [...new Set(removed)], info, keptOrientation: orientation > 1 };
}

// ---------- PNG ----------
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

export function stripPng(bytes) {
  if (!PNG_SIG.every((v, k) => bytes[k] === v)) throw new Error('Not a PNG file');
  const parts = [bytes.subarray(0, 8)];
  const removed = [];
  let info = null;
  let i = 8;
  while (i + 12 <= bytes.length) {
    const len = ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    const type = ascii(bytes, i + 4, 4);
    const end = i + 12 + len;
    if (end > bytes.length) throw new Error('Damaged PNG chunk');
    if (PNG_DROP.has(type)) {
      if (type === 'eXIf') info = readExif(bytes.subarray(i + 8, i + 8 + len));
      removed.push(type === 'eXIf' ? 'EXIF' : type === 'tIME' ? 'Timestamp' : 'Text fields');
    } else parts.push(bytes.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  return { bytes: concat(parts), removed: [...new Set(removed)], info, keptOrientation: false };
}

// ---------- WebP ----------
export function stripWebp(bytes) {
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') throw new Error('Not a WebP file');
  const parts = [];
  const removed = [];
  let info = null;
  let vp8x = null;
  let i = 12;
  while (i + 8 <= bytes.length) {
    const id = ascii(bytes, i, 4);
    const size = (bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24)) >>> 0;
    const end = i + 8 + size + (size & 1);
    if (i + 8 + size > bytes.length) throw new Error('Damaged WebP chunk');
    if (id === 'EXIF' || id === 'XMP ') {
      if (id === 'EXIF') {
        let tiff = bytes.subarray(i + 8, i + 8 + size);
        if (ascii(tiff, 0, 6) === 'Exif\0\0') tiff = tiff.subarray(6);
        info = readExif(tiff);
      }
      removed.push(id === 'EXIF' ? 'EXIF' : 'XMP');
    } else {
      const chunk = bytes.slice(i, Math.min(end, bytes.length));
      if (id === 'VP8X') vp8x = chunk;
      parts.push(chunk);
    }
    i = end;
  }
  if (vp8x) vp8x[8] &= ~(0x08 | 0x04); // clear EXIF and XMP flags
  const body = concat(parts);
  const head = new Uint8Array(12);
  head.set(bytes.subarray(0, 12));
  const riff = body.length + 4;
  head.set([riff & 0xff, (riff >> 8) & 0xff, (riff >> 16) & 0xff, (riff >>> 24) & 0xff], 4);
  return { bytes: concat([head, body]), removed: [...new Set(removed)], info, keptOrientation: false };
}

export function detectFormat(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg';
  if (PNG_SIG.every((v, k) => bytes[k] === v)) return 'png';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp';
  return null;
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
