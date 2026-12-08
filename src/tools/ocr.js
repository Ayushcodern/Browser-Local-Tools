import { html, esc, dropzone, download, setStatus, copyText, formatBytes, baseName, loadImage, canvasToBlob, $ } from '../lib/ui.js';

const UNSURE = 60; // words below this confidence are highlighted
const MAX_RENDER = 3200; // max rendered page side in px for PDF pages

export function mount(root) {
  /** @type {File[]} */
  let files = [];
  /** @type {{label:string, kind:'image'|'pdf', file:File, pageIndex?:number, scale?:number, viewport?:any, width:number, height:number, lines:any[], text:string, confidence:number}[]} */
  let results = [];
  let busy = false;

  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div data-opts hidden class="stack">
        <div class="file-row"><span class="name" data-name></span><button type="button" class="btn btn--ghost btn--sm" data-reset>Change files</button></div>
        <div class="row">
          <span class="muted">Languages:</span>
          <label class="check"><input type="checkbox" data-lang="eng" checked> English</label>
          <label class="check"><input type="checkbox" data-lang="hin"> Hindi (हिंदी)</label>
          <button type="button" class="btn btn--primary" data-run>Read text</button>
        </div>
      </div>
      <div class="status" data-status></div>
      <div class="stats" data-stats></div>
      <div data-result hidden class="stack">
        <div class="row">
          <button type="button" class="btn btn--secondary btn--sm" data-copy>Copy text</button>
          <button type="button" class="btn btn--ghost btn--sm" data-txt>Download .txt</button>
          <button type="button" class="btn btn--primary btn--sm" data-spdf>Make searchable PDF</button>
          <span class="muted">You can edit the text below. Highlighted words are ones the model is unsure about.</span>
        </div>
        <div class="code-pre" data-view contenteditable="plaintext-only" spellcheck="true" style="max-height:520px;font-family:var(--font-sans);font-size:0.9rem;white-space:pre-wrap;cursor:text;outline:none"></div>
      </div>
      <p class="muted" style="margin:0">Runs a text-recognition model on this computer. Works best on clear printed text. Handwriting is not supported. The first run loads the model (a few seconds).</p>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const dropHost = $(panel, '[data-drop]');
  const opts = $(panel, '[data-opts]');
  const runBtn = $(panel, '[data-run]');

  dropHost.appendChild(dropzone({ accept: 'image/*,application/pdf,.pdf', multiple: true, title: 'Drop photos, screenshots or scanned PDFs', sub: 'Or press Ctrl+V to paste a screenshot', onFiles: load }));

  const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

  function load(list) {
    const ok = list.filter((f) => isPdf(f) || f.type.startsWith('image/'));
    if (!ok.length) { setStatus(status, 'Drop images or PDF files.', true); return; }
    files = ok;
    results = [];
    $(panel, '[data-result]').hidden = true;
    $(panel, '[data-stats]').innerHTML = '';
    $(panel, '[data-name]').innerHTML = ok.length === 1
      ? `${esc(ok[0].name)} <span class="muted">· ${formatBytes(ok[0].size)}</span>`
      : `${ok.length} files <span class="muted">· ${formatBytes(ok.reduce((n, f) => n + f.size, 0))}</span>`;
    dropHost.hidden = true;
    opts.hidden = false;
    setStatus(status, '');
    // A single pasted/dropped image starts straight away.
    if (ok.length === 1 && !isPdf(ok[0])) run();
  }

  const langs = () => {
    const l = Array.from(panel.querySelectorAll('[data-lang]:checked')).map((c) => c.dataset.lang);
    return l.length ? l : ['eng'];
  };

  async function run() {
    if (busy) return;
    busy = true;
    runBtn.disabled = true;
    results = [];
    const t0 = performance.now();
    try {
      const { recognize, progressText } = await import('../lib/ocr.js');
      // Build the list of pages to read.
      const jobs = [];
      for (const f of files) {
        if (isPdf(f)) {
          const { openPdf } = await import('../lib/pdfjs.js');
          const pdf = await openPdf(new Uint8Array(await f.arrayBuffer()));
          for (let i = 0; i < pdf.numPages; i++) jobs.push({ kind: 'pdf', file: f, pdf, pageIndex: i, label: `${f.name} · page ${i + 1}` });
        } else jobs.push({ kind: 'image', file: f, label: f.name });
      }
      for (const [n, job] of jobs.entries()) {
        const prefix = jobs.length > 1 ? `Page ${n + 1} of ${jobs.length}: ` : '';
        setStatus(status, `${prefix}preparing…`);
        let source, width, height, scale, viewport;
        if (job.kind === 'pdf') {
          const { renderToCanvas } = await import('../lib/pdfjs.js');
          const page = await job.pdf.getPage(job.pageIndex + 1);
          const base = page.getViewport({ scale: 1 });
          scale = Math.min(2.5, MAX_RENDER / Math.max(base.width, base.height));
          const canvas = document.createElement('canvas');
          const r = renderToCanvas(page, scale, canvas);
          await r.task.promise;
          viewport = r.viewport;
          source = canvas; width = canvas.width; height = canvas.height;
        } else {
          source = await loadImage(job.file);
          width = source.naturalWidth; height = source.naturalHeight;
        }
        const r = await recognize(source, langs(), (m) => setStatus(status, prefix + progressText(m)));
        if (job.kind === 'image') URL.revokeObjectURL(source.src);
        results.push({ ...job, pdf: undefined, scale, viewport, width, height, lines: r.lines, text: r.text.trim(), confidence: r.confidence });
        render();
      }
      const words = results.reduce((n, r) => n + r.lines.reduce((m, l) => m + l.words.length, 0), 0);
      const conf = results.length ? results.reduce((n, r) => n + (r.confidence || 0), 0) / results.length : 0;
      $(panel, '[data-stats]').innerHTML = `
        <div class="stat"><span>Pages</span><strong>${results.length}</strong></div>
        <div class="stat"><span>Words</span><strong>${words.toLocaleString()}</strong></div>
        <div class="stat"><span>Confidence</span><strong>${conf.toFixed(0)}%</strong></div>
        <div class="stat"><span>Time</span><strong>${((performance.now() - t0) / 1000).toFixed(1)} s</strong></div>`;
      setStatus(status, words ? '' : 'No text was found. Try a sharper image, or add Hindi if the text is Hindi.', !words);
    } catch (err) {
      console.error(err);
      setStatus(status, `OCR failed: ${err.message || err}`, true);
    } finally {
      busy = false;
      runBtn.disabled = false;
    }
  }

  function render() {
    const view = $(panel, '[data-view]');
    view.innerHTML = results.map((r) => {
      const head = results.length > 1 ? `<span style="font-weight:600;color:var(--accent)">--- ${esc(r.label)} ---</span>\n` : '';
      const body = r.lines.map((l) => (l.words.length
        ? l.words.map((w) => (w.confidence < UNSURE ? `<mark class="mark" title="Unsure (${Math.round(w.confidence)}%)">${esc(w.text)}</mark>` : esc(w.text))).join(' ')
        : esc(l.text))).join('\n');
      return head + (body || '<span class="muted">No text found on this page.</span>');
    }).join('\n\n');
    $(panel, '[data-result]').hidden = false;
  }

  // Copy and download use the text as you edited it.
  const allText = () => $(panel, '[data-view]').innerText.replace(/\u00a0/g, ' ').trim();

  $(panel, '[data-run]').addEventListener('click', run);
  $(panel, '[data-copy]').addEventListener('click', () => copyText(allText()));
  $(panel, '[data-txt]').addEventListener('click', () => download(allText(), `${files.length === 1 ? baseName(files[0].name) : 'ocr'}-text.txt`, 'text/plain'));
  $(panel, '[data-reset]').addEventListener('click', () => { files = []; results = []; dropHost.hidden = false; opts.hidden = true; $(panel, '[data-result]').hidden = true; $(panel, '[data-stats]').innerHTML = ''; setStatus(status, ''); });

  // ---- Searchable PDF: original look + invisible text layer ----
  $(panel, '[data-spdf]').addEventListener('click', async () => {
    if (!results.length) return;
    setStatus(status, 'Building searchable PDF…');
    try {
      const { PDFDocument, StandardFonts, degrees } = await import('pdf-lib');
      const out = await PDFDocument.create();
      const font = await out.embedFont(StandardFonts.Helvetica);
      const okChar = new Map();
      const clean = (s) => [...s].filter((ch) => {
        if (!okChar.has(ch)) { try { font.widthOfTextAtSize(ch, 10); okChar.set(ch, true); } catch { okChar.set(ch, false); } }
        return okChar.get(ch);
      }).join('');
      const srcDocs = new Map();
      let skipped = 0;

      for (const r of results) {
        let page, place;
        if (r.kind === 'pdf') {
          if (!srcDocs.has(r.file)) srcDocs.set(r.file, await PDFDocument.load(await r.file.arrayBuffer(), { ignoreEncryption: true }));
          [page] = await out.copyPages(srcDocs.get(r.file), [r.pageIndex]);
          out.addPage(page);
          const vp = r.viewport;
          place = (b) => { const [x, y] = vp.convertToPdfPoint(b.x0, b.y1); return { x, y, w: (b.x1 - b.x0) / r.scale, h: (b.y1 - b.y0) / r.scale, rotate: degrees(vp.rotation) }; };
        } else {
          const k = 0.75; // 96 dpi image pixels -> points
          let bytes = new Uint8Array(await r.file.arrayBuffer());
          let img;
          if (r.file.type === 'image/jpeg') img = await out.embedJpg(bytes);
          else if (r.file.type === 'image/png') img = await out.embedPng(bytes);
          else {
            const el = await loadImage(r.file);
            const c = document.createElement('canvas');
            c.width = el.naturalWidth; c.height = el.naturalHeight;
            c.getContext('2d').drawImage(el, 0, 0);
            URL.revokeObjectURL(el.src);
            img = await out.embedJpg(new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.9)).arrayBuffer()));
          }
          const W = r.width * k, H = r.height * k;
          page = out.addPage([W, H]);
          page.drawImage(img, { x: 0, y: 0, width: W, height: H });
          place = (b) => ({ x: b.x0 * k, y: H - b.y1 * k, w: (b.x1 - b.x0) * k, h: (b.y1 - b.y0) * k, rotate: degrees(0) });
        }
        for (const line of r.lines) {
          for (const w of line.words) {
            const text = clean(w.text || '');
            if (!text) { if (w.text?.trim()) skipped++; continue; }
            const p = place(w.bbox);
            const w1 = font.widthOfTextAtSize(text, 1);
            if (!(w1 > 0) || !(p.w > 0)) continue;
            const size = Math.max(1, Math.min(p.w / w1, p.h * 1.5));
            page.drawText(text, { x: p.x, y: p.y + p.h * 0.15, size, font, opacity: 0, rotate: p.rotate });
          }
        }
      }
      const bytes = await out.save({ useObjectStreams: true });
      download(bytes, `${files.length === 1 ? baseName(files[0].name) : 'ocr'}-searchable.pdf`, 'application/pdf');
      setStatus(status, `Searchable PDF downloaded (${formatBytes(bytes.length)}).${skipped ? ` ${skipped} non-English words (e.g. Hindi) could not be added to the hidden text layer; use Copy text for those.` : ''}`);
    } catch (err) {
      console.error(err);
      setStatus(status, `Could not build the PDF: ${err.message}`, true);
    }
  });

  return { acceptFiles: load };
}
