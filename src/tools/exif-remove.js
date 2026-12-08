import JSZip from 'jszip';
import { stripJpeg, stripPng, stripWebp, detectFormat } from '../lib/metadata.js';
import { html, esc, dropzone, download, formatBytes, setStatus, loadImage, canvasToBlob, baseName, $ } from '../lib/ui.js';

const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const EXT = { jpeg: 'jpg', png: 'png', webp: 'webp' };

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div class="table-wrap" data-table hidden>
        <table class="table">
          <thead><tr><th>File</th><th>Found</th><th>Removed</th><th>Size</th></tr></thead>
          <tbody data-rows></tbody>
        </table>
      </div>
      <div class="status" data-status></div>
      <p class="muted" style="margin:0">JPEG, PNG and WebP are cleaned losslessly: pixels are not re-encoded. Photos that were rotated by their camera keep only the rotation flag, so they stay upright. Other formats are redrawn as PNG.</p>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const rows = $(panel, '[data-rows]');

  $(panel, '[data-drop]').appendChild(dropzone({ accept: 'image/*', multiple: true, title: 'Drop photos to clean', sub: 'GPS location, camera model and dates are removed', onFiles: run }));

  async function clean(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const fmt = detectFormat(bytes);
    if (fmt) {
      const r = (fmt === 'jpeg' ? stripJpeg : fmt === 'png' ? stripPng : stripWebp)(bytes);
      return { ...r, blob: new Blob([r.bytes], { type: MIME[fmt] }), name: `${baseName(file.name)}-clean.${EXT[fmt]}` };
    }
    const img = await loadImage(file);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    URL.revokeObjectURL(img.src);
    return { removed: ['All (redrawn)'], info: null, blob: await canvasToBlob(c, 'image/png'), name: `${baseName(file.name)}-clean.png` };
  }

  function found(info) {
    if (!info) return '<span class="muted">-</span>';
    const bits = [];
    if (info.gps) bits.push('<strong>GPS location</strong>');
    if (info.make || info.model) bits.push(esc(`${info.make} ${info.model}`.trim()));
    if (info.date) bits.push(esc(info.date));
    return bits.join(' · ') || '<span class="muted">EXIF block</span>';
  }

  async function run(files) {
    const done = [];
    rows.innerHTML = '';
    $(panel, '[data-table]').hidden = false;
    for (const [i, f] of files.entries()) {
      setStatus(status, `Cleaning ${i + 1} of ${files.length}…`);
      try {
        const r = await clean(f);
        done.push(r);
        rows.insertAdjacentHTML('beforeend', `<tr><td>${esc(f.name)}</td><td>${found(r.info)}</td><td>${r.removed.length ? esc(r.removed.join(', ')) : 'Nothing to remove'}</td><td>${formatBytes(f.size)} → ${formatBytes(r.blob.size)}</td></tr>`);
      } catch (err) {
        rows.insertAdjacentHTML('beforeend', `<tr><td>${esc(f.name)}</td><td colspan="3">Failed: ${esc(err.message)}</td></tr>`);
      }
    }
    if (!done.length) { setStatus(status, 'No files could be cleaned.', true); return; }
    if (done.length === 1) download(done[0].blob, done[0].name);
    else {
      const zip = new JSZip();
      done.forEach((d) => zip.file(d.name, d.blob));
      download(await zip.generateAsync({ type: 'blob' }), 'clean-photos.zip');
    }
    setStatus(status, `Done: ${done.length} file${done.length === 1 ? '' : 's'} cleaned and downloaded.`);
  }

  return { acceptFiles: run };
}
