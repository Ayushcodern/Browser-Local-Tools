// Small DOM helpers shared by all DEB tools.

/** Escape text for safe insertion into innerHTML. */
export function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Create an element from an HTML string (caller must escape dynamic values). */
export function html(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}

export const $ = (root, sel) => root.querySelector(sel);
export const $$ = (root, sel) => Array.from(root.querySelectorAll(sel));

export function toast(message, kind = 'ok') {
  let host = document.querySelector('.toast-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'toast-host';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = kind === 'err' ? 'toast toast--err' : 'toast';
  el.setAttribute('role', 'status');
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => el.classList.add('is-leaving'), 2600);
  setTimeout(() => el.remove(), 2900);
}

export function formatBytes(n) {
  if (!Number.isFinite(n)) return '-';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2)} ${units[i]}`;
}

export function download(blobOrBytes, filename, type = 'application/octet-stream') {
  const blob = blobOrBytes instanceof Blob ? blobOrBytes : new Blob([blobOrBytes], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard');
  } catch {
    toast('Copy failed. Select the text and copy it manually.', 'err');
  }
}

export function baseName(filename) {
  const i = filename.lastIndexOf('.');
  return i > 0 ? filename.slice(0, i) : filename;
}

/**
 * Standard drop zone used by every file tool.
 * @param {{accept?: string, multiple?: boolean, title?: string, sub?: string, onFiles: (files: File[]) => void}} opts
 */
export function dropzone({ accept = '', multiple = false, title, sub, onFiles }) {
  const el = html(`
    <div class="dropzone" tabindex="0" role="button">
      <div class="dropzone-icon" aria-hidden="true">↑</div>
      <p class="dropzone-title">${esc(title || (multiple ? 'Drop files here' : 'Drop a file here'))}</p>
      <p class="dropzone-sub">${esc(sub || 'or click to choose from this computer')}</p>
      <p class="dropzone-note">0 bytes uploaded · processed on this device</p>
      <input type="file" class="sr-only" ${accept ? `accept="${esc(accept)}"` : ''} ${multiple ? 'multiple' : ''}>
    </div>`);
  const input = el.querySelector('input');
  const emit = (list) => {
    const files = Array.from(list || []);
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };
  el.addEventListener('click', (e) => { if (e.target !== input) input.click(); });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => { emit(input.files); input.value = ''; });
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('is-dragover'); });
  el.addEventListener('dragleave', () => el.classList.remove('is-dragover'));
  el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('is-dragover'); emit(e.dataTransfer.files); });
  return el;
}

export function setStatus(el, message, isError = false) {
  el.textContent = message || '';
  el.classList.toggle('status--err', Boolean(isError));
}

/** Load a File as an HTMLImageElement. Caller should revoke img.src when done. */
export function loadImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Cannot read ${file.name} as an image`));
    img.src = URL.createObjectURL(file);
  });
}

export function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('This browser cannot encode that format'))), type, quality);
  });
}

/** Move item `from` to position `to` in a copy of `list`. */
export function moveItem(list, from, to) {
  const out = [...list];
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
}

/**
 * Drag-to-reorder for a list whose rows are `[data-idx]` elements.
 * Call once; rows can be re-rendered freely. onMove(from, to) must re-render.
 */
export function sortable(container, onMove) {
  let from = -1;
  container.addEventListener('dragstart', (e) => {
    const row = e.target.closest('[data-idx]');
    if (!row) return;
    from = +row.dataset.idx;
    row.style.opacity = '0.5';
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(from));
  });
  container.addEventListener('dragend', (e) => { const row = e.target.closest('[data-idx]'); if (row) row.style.opacity = ''; from = -1; });
  container.addEventListener('dragover', (e) => {
    if (from < 0) return;
    e.preventDefault();
    e.stopPropagation();
    container.querySelectorAll('[data-idx]').forEach((r) => { r.style.borderColor = ''; });
    const row = e.target.closest('[data-idx]');
    if (row) row.style.borderColor = 'var(--accent)';
  });
  container.addEventListener('drop', (e) => {
    if (from < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const row = e.target.closest('[data-idx]');
    const to = row ? +row.dataset.idx : -1;
    const f = from;
    from = -1;
    if (to >= 0 && to !== f) onMove(f, to);
    else container.querySelectorAll('[data-idx]').forEach((r) => { r.style.borderColor = ''; r.style.opacity = ''; });
  });
}

/** Bundle several outputs: one file downloads directly, more go into a ZIP. */
export async function downloadMany(outputs, zipName) {
  if (outputs.length === 1) { download(outputs[0].data, outputs[0].name); return; }
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const used = new Set();
  for (const o of outputs) {
    let name = o.name, n = 2;
    while (used.has(name)) name = o.name.replace(/(\.[^.]*)?$/, `-${n++}$1`);
    used.add(name);
    zip.file(name, o.data);
  }
  download(await zip.generateAsync({ type: 'blob' }), zipName);
}

export const extFor = (mime) => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mime] || 'bin');
