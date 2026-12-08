// Copies the OCR engine, OCR language models and pdf.js support files from
// node_modules into public/, so DEB serves them itself and works offline.
// Runs automatically before `npm run dev` and `npm run build`.
import { cpSync, mkdirSync, existsSync, readdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const nm = join(root, 'node_modules');
const pub = join(root, 'public');

function copyFile(from, to) {
  if (!existsSync(from)) throw new Error(`Missing ${from}. Run npm install.`);
  mkdirSync(join(to, '..'), { recursive: true });
  copyFileSync(from, to);
}

// ---- Tesseract OCR ----
copyFile(join(nm, 'tesseract.js/dist/worker.min.js'), join(pub, 'ocr/worker.min.js'));
const core = join(nm, 'tesseract.js-core');
mkdirSync(join(pub, 'ocr/core'), { recursive: true });
let cores = 0;
for (const f of readdirSync(core)) {
  if (/lstm\.wasm\.js$/.test(f)) { copyFileSync(join(core, f), join(pub, 'ocr/core', f)); cores++; }
}
for (const lang of ['eng', 'hin']) {
  copyFile(join(nm, `@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`), join(pub, `ocr/lang/${lang}.traineddata.gz`));
}

// ---- pdf.js support files (fonts, character maps, image decoders) ----
const pdfjs = join(nm, 'pdfjs-dist');
const dirs = [];
for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  if (existsSync(join(pdfjs, d))) { cpSync(join(pdfjs, d), join(pub, 'pdfjs', d), { recursive: true }); dirs.push(d); }
}

console.log(`vendor files: OCR worker, ${cores} OCR cores, eng+hin models; pdf.js ${dirs.join(', ')}`);
