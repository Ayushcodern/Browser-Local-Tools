import JSZip from 'jszip';
import { html, esc, dropzone, download, formatBytes, setStatus, loadImage, canvasToBlob, baseName, extFor, $ } from '../lib/ui.js';

export function mount(root) {
  /** @type {File[]} */
  let files = [];

  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div class="file-list" data-list></div>
      <div class="grid-3">
        <label class="field">Convert to
          <select class="select" data-fmt>
            <option value="image/png">PNG (lossless)</option>
            <option value="image/jpeg">JPEG</option>
            <option value="image/webp">WebP</option>
          </select>
        </label>
        <label class="field">Quality: <span data-qv>90</span>% <span class="muted">(JPEG / WebP)</span>
          <input type="range" min="10" max="100" value="90" data-q />
        </label>
        <div class="field" style="justify-content:flex-end"><button type="button" class="btn btn--primary" data-run disabled>Convert</button></div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const list = $(panel, '[data-list]');
  const runBtn = $(panel, '[data-run]');
  const status = $(panel, '[data-status]');

  $(panel, '[data-drop]').appendChild(dropzone({ accept: 'image/*', multiple: true, title: 'Drop images to convert', onFiles: add }));

  function add(list) { files.push(...list.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name))); render(); }
  function render() {
    list.innerHTML = files.map((f, i) => `
      <div class="file-row"><span class="name">${esc(f.name)} <span class="muted">· ${formatBytes(f.size)}</span></span>
      <span class="acts"><button type="button" class="btn btn--ghost btn--sm" data-del="${i}" aria-label="Remove">✕</button></span></div>`).join('');
    runBtn.disabled = files.length === 0;
  }
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) { files.splice(+b.dataset.del, 1); render(); } });
  $(panel, '[data-q]').addEventListener('input', (e) => { $(panel, '[data-qv]').textContent = e.target.value; });

  runBtn.addEventListener('click', async () => {
    const fmt = $(panel, '[data-fmt]').value;
    const q = +$(panel, '[data-q]').value / 100;
    runBtn.disabled = true;
    try {
      const outputs = [];
      for (const [i, f] of files.entries()) {
        setStatus(status, `Converting ${i + 1} of ${files.length}…`);
        const img = await loadImage(f);
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        if (fmt === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(img.src);
        outputs.push({ name: `${baseName(f.name)}.${extFor(fmt)}`, blob: await canvasToBlob(c, fmt, q) });
      }
      if (outputs.length === 1) download(outputs[0].blob, outputs[0].name);
      else {
        const zip = new JSZip();
        const used = new Set();
        for (const o of outputs) {
          let name = o.name, n = 2;
          while (used.has(name)) name = o.name.replace(/(\.\w+)$/, `-${n++}$1`);
          used.add(name);
          zip.file(name, o.blob);
        }
        download(await zip.generateAsync({ type: 'blob' }), 'converted-images.zip');
      }
      setStatus(status, `Done: ${outputs.length} image${outputs.length === 1 ? '' : 's'} converted.`);
    } catch (err) {
      setStatus(status, `Conversion failed: ${err.message}`, true);
    } finally {
      render();
    }
  });

  return { acceptFiles: add };
}
