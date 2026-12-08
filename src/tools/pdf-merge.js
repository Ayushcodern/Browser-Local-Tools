import { PDFDocument } from 'pdf-lib';
import { html, esc, dropzone, download, formatBytes, setStatus, sortable, moveItem, $ } from '../lib/ui.js';

export function mount(root) {
  /** @type {{file: File, pages: number|null}[]} */
  let items = [];

  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div class="file-list" data-list></div>
      <div class="row-between">
        <span class="muted" data-summary></span>
        <div class="row">
          <button type="button" class="btn btn--ghost btn--sm" data-sort>Sort by name</button>
          <button type="button" class="btn btn--ghost btn--sm" data-clear hidden>Clear</button>
          <button type="button" class="btn btn--primary" data-run disabled>Merge PDFs</button>
        </div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const list = $(panel, '[data-list]');
  const runBtn = $(panel, '[data-run]');
  const clearBtn = $(panel, '[data-clear]');
  const status = $(panel, '[data-status]');

  $(panel, '[data-drop]').appendChild(
    dropzone({ accept: 'application/pdf,.pdf', multiple: true, title: 'Drop PDFs to merge', sub: 'Add two or more files, then set the order', onFiles: add }),
  );

  async function countPages(item) {
    try {
      const doc = await PDFDocument.load(await item.file.arrayBuffer(), { updateMetadata: false });
      item.pages = doc.getPageCount();
    } catch {
      item.pages = -1;
    }
    render();
  }

  function add(files) {
    const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (pdfs.length < files.length) setStatus(status, 'Skipped files that are not PDFs.', true);
    else setStatus(status, '');
    for (const file of pdfs) {
      const item = { file, pages: null };
      items.push(item);
      countPages(item);
    }
    render();
  }

  function render() {
    list.innerHTML = items.map((it, i) => {
      const pages = it.pages === null ? 'reading…' : it.pages < 0 ? 'cannot read (encrypted or damaged)' : `${it.pages} page${it.pages === 1 ? '' : 's'}`;
      return `
      <div class="file-row" draggable="true" data-idx="${i}" style="cursor:grab">
        <span class="name"><span class="muted" aria-hidden="true">⠿</span> <strong>${i + 1}.</strong> ${esc(it.file.name)} <span class="muted">· ${formatBytes(it.file.size)} · ${pages}</span></span>
        <span class="acts">
          <button type="button" class="btn btn--ghost btn--sm" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
          <button type="button" class="btn btn--ghost btn--sm" data-down="${i}" ${i === items.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
          <button type="button" class="btn btn--ghost btn--sm" data-del="${i}" aria-label="Remove">✕</button>
        </span>
      </div>`;
    }).join('');
    const total = items.reduce((n, it) => n + (it.pages > 0 ? it.pages : 0), 0);
    $(panel, '[data-summary]').textContent = items.length ? `${items.length} files · ${total} pages` : '';
    runBtn.disabled = items.length < 2 || items.some((it) => it.pages === null || it.pages < 0);
    clearBtn.hidden = items.length === 0;
  }

  list.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const swap = (a, c) => { [items[a], items[c]] = [items[c], items[a]]; };
    if (b.dataset.up) swap(+b.dataset.up, +b.dataset.up - 1);
    else if (b.dataset.down) swap(+b.dataset.down, +b.dataset.down + 1);
    else if (b.dataset.del) items.splice(+b.dataset.del, 1);
    render();
  });
  sortable(list, (from, to) => { items = moveItem(items, from, to); render(); });
  clearBtn.addEventListener('click', () => { items = []; setStatus(status, ''); render(); });
  $(panel, '[data-sort]').addEventListener('click', () => {
    items = [...items].sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }));
    render();
  });

  runBtn.addEventListener('click', async () => {
    runBtn.disabled = true;
    setStatus(status, 'Merging…');
    try {
      const out = await PDFDocument.create();
      for (const it of items) {
        const src = await PDFDocument.load(await it.file.arrayBuffer());
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
      }
      const bytes = await out.save();
      download(bytes, 'merged.pdf', 'application/pdf');
      setStatus(status, `Done: ${out.getPageCount()} pages, ${formatBytes(bytes.length)}.`);
    } catch (err) {
      setStatus(status, `Merge failed: ${err.message}`, true);
    } finally {
      render();
    }
  });

  render();
  return { acceptFiles: add };
}
