// pdf.js loader. Imported dynamically, so only the editor and OCR pages load it.
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
const abs = (p) => new URL(p, location.href).href;

export { pdfjsLib };

/** Open PDF bytes. A copy is passed because pdf.js takes ownership of the buffer. */
export function openPdf(bytes) {
  return pdfjsLib.getDocument({
    data: bytes.slice(),
    cMapUrl: abs('/pdfjs/cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: abs('/pdfjs/standard_fonts/'),
    wasmUrl: abs('/pdfjs/wasm/'),
    iccUrl: abs('/pdfjs/iccs/'),
    isEvalSupported: false,
  }).promise;
}

/** Render a page into a canvas at `scale` (CSS px per PDF point). Returns { viewport, task }. */
export function renderToCanvas(page, scale, canvas, dpr = 1) {
  const viewport = page.getViewport({ scale });
  canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
  canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const task = page.render({
    canvasContext: ctx,
    canvas,
    viewport,
    transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
  });
  return { viewport, task };
}
