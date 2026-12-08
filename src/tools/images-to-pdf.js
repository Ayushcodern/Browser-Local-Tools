import { PDFDocument } from 'pdf-lib';
import { html, esc, dropzone, download, formatBytes, setStatus, loadImage, canvasToBlob, sortable, moveItem, $ } from '../lib/ui.js';

const PAGE = { a4: [595.28, 841.89], letter: [612, 792] };

export function mount(root) {
  /** @type {File[]} */
  let files = [];

  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div class="file-list" data-list></div>
      <div class="grid-3">
        <label class="field">Page size
          <select class="select" data-size>
            <option value="fit">Same as each image</option>
            <option value="a4">A4</option>
            <option value="letter">US Letter</option>
          </select>
        </label>
        <label class="field">Margin
          <select class="select" data-margin>
            <option value="0">None</option>
            <option value="18" selected>Small</option>
            <option value="36">Large</option>
          </select>
        </label>
        <div class="field" style="justify-content:flex-end"><button type="button" class="btn btn--primary" data-run disabled>Create PDF</button></div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const list = $(panel, '[data-list]');
  const runBtn = $(panel, '[data-run]');
  const status = $(panel, '[data-status]');

  $(panel, '[data-drop]').appendChild(dropzone({ accept: 'image/*', multiple: true, title: 'Drop images', sub: 'JPEG, PNG, WebP and more. Set the order below.', onFiles: add }));

  function add(list) {
    files.push(...list.filter((f) => f.type.startsWith('image/')));
    render();
  }
  function render() {
    list.innerHTML = files.map((f, i) => `
      <div class="file-row" draggable="true" data-idx="${i}" style="cursor:grab">
        <span class="name"><span class="muted" aria-hidden="true">⠿</span> <strong>${i + 1}.</strong> ${esc(f.name)} <span class="muted">· ${formatBytes(f.size)}</span></span>
        <span class="acts">
          <button type="button" class="btn btn--ghost btn--sm" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
          <button type="button" class="btn btn--ghost btn--sm" data-down="${i}" ${i === files.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
          <button type="button" class="btn btn--ghost btn--sm" data-del="${i}" aria-label="Remove">✕</button>
        </span>
      </div>`).join('');
    runBtn.disabled = files.length === 0;
  }
  sortable(list, (from, to) => { files = moveItem(files, from, to); render(); });
  list.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const swap = (a, c) => { [files[a], files[c]] = [files[c], files[a]]; };
    if (b.dataset.up) swap(+b.dataset.up, +b.dataset.up - 1);
    else if (b.dataset.down) swap(+b.dataset.down, +b.dataset.down + 1);
    else if (b.dataset.del) files.splice(+b.dataset.del, 1);
    render();
  });

  async function embed(doc, file) {
    const bytes = await file.arrayBuffer();
    if (file.type === 'image/jpeg') return doc.embedJpg(bytes);
    if (file.type === 'image/png') return doc.embedPng(bytes);
    // Other formats (WebP, GIF, BMP, AVIF): draw to a canvas, then embed as PNG.
    const img = await loadImage(file);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    URL.revokeObjectURL(img.src);
    return doc.embedPng(await (await canvasToBlob(c, 'image/png')).arrayBuffer());
  }

  runBtn.addEventListener('click', async () => {
    runBtn.disabled = true;
    setStatus(status, 'Building PDF…');
    try {
      const doc = await PDFDocument.create();
      const size = $(panel, '[data-size]').value;
      const margin = +$(panel, '[data-margin]').value;
      for (const f of files) {
        const img = await embed(doc, f);
        let [pw, ph] = size === 'fit' ? [img.width + margin * 2, img.height + margin * 2] : PAGE[size];
        if (size !== 'fit' && img.width > img.height) [pw, ph] = [ph, pw]; // landscape page for wide images
        const scale = Math.min((pw - margin * 2) / img.width, (ph - margin * 2) / img.height, size === 'fit' ? 1 : Infinity);
        const w = img.width * scale, h = img.height * scale;
        doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
      }
      const bytes = await doc.save();
      download(bytes, 'images.pdf', 'application/pdf');
      setStatus(status, `Done: ${files.length} page${files.length === 1 ? '' : 's'}, ${formatBytes(bytes.length)}.`);
    } catch (err) {
      setStatus(status, `Could not build the PDF: ${err.message}`, true);
    } finally {
      render();
    }
  });

  return { acceptFiles: add };
}
