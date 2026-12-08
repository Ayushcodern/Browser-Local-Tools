import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { html, esc, dropzone, download, formatBytes, setStatus, baseName, $ } from '../lib/ui.js';

/** Parse "1-3, 5, 8-" into [[1,3],[5,5],[8,total]]. Throws on invalid input. */
export function parseRanges(text, total) {
  const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Enter at least one page or range');
  return parts.map((p) => {
    const m = p.match(/^(\d*)\s*-\s*(\d*)$|^(\d+)$/);
    if (!m) throw new Error(`"${p}" is not a page or range`);
    let a, b;
    if (m[3]) a = b = +m[3];
    else { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : total; }
    if (a < 1 || b > total || a > b) throw new Error(`"${p}" is outside pages 1-${total}`);
    return [a, b];
  });
}

export function mount(root) {
  let file = null;
  let src = null;

  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div data-opts hidden class="stack">
        <div class="file-row"><span class="name" data-name></span><button type="button" class="btn btn--ghost btn--sm" data-reset>Change file</button></div>
        <div class="tabs" role="group" aria-label="Split mode">
          <button type="button" class="tab is-active" data-mode="ranges">By ranges</button>
          <button type="button" class="tab" data-mode="every">Every page</button>
          <button type="button" class="tab" data-mode="n">Every N pages</button>
        </div>
        <div class="stack" data-for="ranges">
          <label class="field">Page ranges
            <input class="input" data-ranges placeholder="e.g. 1-3, 5, 8-" />
          </label>
          <label class="check"><input type="checkbox" data-one> Put all these pages into one PDF (instead of one PDF per range)</label>
        </div>
        <label class="field" data-for="n" hidden>Pages per file
          <input class="input" type="number" min="1" value="2" data-n />
        </label>
        <div class="row"><button type="button" class="btn btn--primary" data-run>Split PDF</button></div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const opts = $(panel, '[data-opts]');
  const dropHost = $(panel, '[data-drop]');
  let mode = 'ranges';

  dropHost.appendChild(dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF to split', onFiles: (f) => load(f[0]) }));

  async function load(f) {
    setStatus(status, 'Reading…');
    try {
      src = await PDFDocument.load(await f.arrayBuffer());
      file = f;
      $(panel, '[data-name]').innerHTML = `${esc(f.name)} <span class="muted">· ${formatBytes(f.size)} · ${src.getPageCount()} pages</span>`;
      $(panel, '[data-ranges]').value = `1-${src.getPageCount()}`;
      dropHost.hidden = true;
      opts.hidden = false;
      setStatus(status, '');
    } catch (err) {
      setStatus(status, `Cannot open this PDF (it may be encrypted or damaged): ${err.message}`, true);
    }
  }

  panel.querySelectorAll('[data-mode]').forEach((t) =>
    t.addEventListener('click', () => {
      mode = t.dataset.mode;
      panel.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-active', x === t));
      panel.querySelectorAll('[data-for="ranges"]').forEach((x) => { x.hidden = mode !== 'ranges'; });
      $(panel, '[data-for="n"]').hidden = mode !== 'n';
    }),
  );
  $(panel, '[data-reset]').addEventListener('click', () => { file = src = null; dropHost.hidden = false; opts.hidden = true; setStatus(status, ''); });

  $(panel, '[data-run]').addEventListener('click', async () => {
    const total = src.getPageCount();
    let ranges;
    try {
      if (mode === 'every') ranges = Array.from({ length: total }, (_, i) => [i + 1, i + 1]);
      else if (mode === 'n') {
        const n = Math.floor(+$(panel, '[data-n]').value);
        if (!(n >= 1)) throw new Error('Pages per file must be 1 or more');
        ranges = [];
        for (let a = 1; a <= total; a += n) ranges.push([a, Math.min(a + n - 1, total)]);
      } else ranges = parseRanges($(panel, '[data-ranges]').value, total);
    } catch (err) {
      setStatus(status, err.message, true);
      return;
    }
    setStatus(status, 'Splitting…');
    try {
      const stem = baseName(file.name);
      const outputs = [];
      if (mode === 'ranges' && $(panel, '[data-one]').checked) {
        const doc = await PDFDocument.create();
        const idx = ranges.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
        (await doc.copyPages(src, idx)).forEach((p) => doc.addPage(p));
        download(await doc.save(), `${stem}-pages.pdf`, 'application/pdf');
        setStatus(status, `Done: ${idx.length} page${idx.length === 1 ? '' : 's'} in one PDF.`);
        return;
      }
      for (const [a, b] of ranges) {
        const doc = await PDFDocument.create();
        const pages = await doc.copyPages(src, Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
        pages.forEach((p) => doc.addPage(p));
        outputs.push({ name: a === b ? `${stem}-p${a}.pdf` : `${stem}-p${a}-${b}.pdf`, bytes: await doc.save() });
      }
      if (outputs.length === 1) download(outputs[0].bytes, outputs[0].name, 'application/pdf');
      else {
        const zip = new JSZip();
        outputs.forEach((o) => zip.file(o.name, o.bytes));
        download(await zip.generateAsync({ type: 'blob' }), `${stem}-split.zip`);
      }
      setStatus(status, `Done: ${outputs.length} file${outputs.length === 1 ? '' : 's'}${outputs.length > 1 ? ' in one ZIP' : ''}.`);
    } catch (err) {
      setStatus(status, `Split failed: ${err.message}`, true);
    }
  });

  return { acceptFiles: (f) => load(f[0]) };
}
