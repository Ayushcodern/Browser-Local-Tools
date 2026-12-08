// Local OCR with Tesseract (LSTM neural-network model, WebAssembly).
// The engine and language models are served from /ocr/ by DEB itself, so OCR
// works offline and images never leave this computer.

const abs = (p) => new URL(p, location.href).href;
const state = { key: '', worker: null, onProgress: null };

export const LANGS = { eng: 'English', hin: 'Hindi (हिंदी)' };

export async function getWorker(langs, onProgress) {
  state.onProgress = onProgress;
  const key = langs.join('+');
  if (state.worker && state.key === key) return state.worker;
  if (state.worker) { await state.worker.terminate(); state.worker = null; }
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(langs, 1 /* LSTM only */, {
    workerPath: abs('/ocr/worker.min.js'),
    corePath: abs('/ocr/core'),
    langPath: abs('/ocr/lang'),
    gzip: true,
    logger: (m) => state.onProgress?.(m),
  });
  state.worker = worker;
  state.key = key;
  return worker;
}

const STATUS = {
  'loading tesseract core': 'Loading OCR engine',
  'initializing tesseract': 'Starting OCR engine',
  'loading language traineddata': 'Loading language model',
  'initializing api': 'Preparing',
  'recognizing text': 'Reading text',
};
export function progressText(m) {
  const pct = typeof m?.progress === 'number' ? ` ${Math.round(m.progress * 100)}%` : '';
  return (STATUS[m?.status] || m?.status || 'Working') + pct;
}

/**
 * Clean up an image for OCR: enlarge small images, convert to grayscale and
 * stretch contrast. Returns the canvas and the enlargement factor.
 */
export function preprocess(source) {
  const sw = source.naturalWidth || source.width;
  const sh = source.naturalHeight || source.height;
  const factor = sw < 1400 ? Math.min(3, 1800 / sw) : 1;
  const c = document.createElement('canvas');
  c.width = Math.round(sw * factor);
  c.height = Math.round(sh * factor);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const y = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
    d[i] = y;
    hist[y]++;
  }
  const total = d.length / 4;
  let lo = 0, hi = 255, acc = 0;
  while (lo < 254 && (acc += hist[lo]) < total * 0.01) lo++;
  acc = 0;
  while (hi > lo + 1 && (acc += hist[hi]) < total * 0.01) hi--;
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, (((d[i] - lo) * 255) / range) | 0));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(img, 0, 0);
  return { canvas: c, factor };
}

/**
 * Recognise text in an image/canvas.
 * Returns { text, confidence, lines: [{ text, confidence, bbox, words: [{ text, confidence, bbox }] }] }
 * with every bbox in the SOURCE image's pixels.
 */
export async function recognize(source, langs, onProgress) {
  const { canvas, factor } = preprocess(source);
  const worker = await getWorker(langs, onProgress);
  const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
  const box = (b) => ({ x0: b.x0 / factor, y0: b.y0 / factor, x1: b.x1 / factor, y1: b.y1 / factor });
  const lines = [];
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        lines.push({
          text: (line.text || '').replace(/\n+$/, ''),
          confidence: line.confidence,
          bbox: box(line.bbox),
          words: (line.words || []).map((w) => ({ text: w.text, confidence: w.confidence, bbox: box(w.bbox) })),
        });
      }
    }
  }
  return { text: data.text || lines.map((l) => l.text).join('\n'), confidence: data.confidence, lines };
}
