// Shared shell for single-PDF tools: drop a PDF, set options, run, download.
import { PDFDocument } from 'pdf-lib';
import { html, esc, dropzone, download, formatBytes, setStatus, baseName, $ } from './ui.js';

/**
 * @param {HTMLElement} root
 * @param {{ title: string, optionsHtml: string, runLabel: string, suffix: string,
 *           onLoad?: (doc: PDFDocument, panel: HTMLElement) => void,
 *           run: (doc: PDFDocument, panel: HTMLElement) => Promise<string>|string }} cfg
 */
export function pdfTool(root, cfg) {
  let file = null;
  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div data-opts hidden class="stack">
        <div class="file-row"><span class="name" data-name></span><button type="button" class="btn btn--ghost btn--sm" data-reset>Change file</button></div>
        ${cfg.optionsHtml}
        <div class="row"><button type="button" class="btn btn--primary" data-run>${esc(cfg.runLabel)}</button></div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const dropHost = $(panel, '[data-drop]');
  const opts = $(panel, '[data-opts]');

  dropHost.appendChild(dropzone({ accept: 'application/pdf,.pdf', title: cfg.title, onFiles: (f) => load(f[0]) }));

  async function load(f) {
    setStatus(status, 'Reading…');
    try {
      const doc = await PDFDocument.load(await f.arrayBuffer(), { updateMetadata: false });
      file = f;
      $(panel, '[data-name]').innerHTML = `${esc(f.name)} <span class="muted">· ${formatBytes(f.size)} · ${doc.getPageCount()} pages</span>`;
      cfg.onLoad?.(doc, panel);
      dropHost.hidden = true;
      opts.hidden = false;
      setStatus(status, '');
    } catch (err) {
      setStatus(status, `Cannot open this PDF (it may be encrypted or damaged): ${err.message}`, true);
    }
  }

  $(panel, '[data-reset]').addEventListener('click', () => { file = null; dropHost.hidden = false; opts.hidden = true; setStatus(status, ''); });
  $(panel, '[data-run]').addEventListener('click', async () => {
    try {
      // Reload each run so repeated clicks never stack changes.
      const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
      const msg = await cfg.run(doc, panel);
      const bytes = await doc.save({ useObjectStreams: true });
      download(bytes, `${baseName(file.name)}-${cfg.suffix}.pdf`, 'application/pdf');
      setStatus(status, `${msg} · ${formatBytes(bytes.length)}`);
    } catch (err) {
      setStatus(status, err.message, true);
    }
  });

  return { acceptFiles: (f) => load(f[0]) };
}
