import { html, esc, dropzone, download, formatBytes, setStatus, loadImage, canvasToBlob, baseName, extFor, $ } from '../lib/ui.js';

const RATIOS = { free: 0, '1:1': 1, '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9, '9:16': 9 / 16, '4:5': 4 / 5 };

export function mount(root) {
  let img = null;
  let file = null;

  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div data-work hidden class="stack">
        <div class="file-row"><span class="name" data-name></span><button type="button" class="btn btn--ghost btn--sm" data-reset>Change image</button></div>
        <div class="tabs" role="group" aria-label="Aspect ratio" data-ratios>
          ${Object.keys(RATIOS).map((r, i) => `<button type="button" class="tab${i === 0 ? ' is-active' : ''}" data-r="${r}">${r === 'free' ? 'Free' : r}</button>`).join('')}
        </div>
        <div class="grid-3">
          <label class="field">Left (px)<input class="input" type="number" min="0" data-x /></label>
          <label class="field">Top (px)<input class="input" type="number" min="0" data-y /></label>
          <div></div>
          <label class="field">Width (px)<input class="input" type="number" min="1" data-w /></label>
          <label class="field">Height (px)<input class="input" type="number" min="1" data-h /></label>
          <div class="field" style="justify-content:flex-end"><button type="button" class="btn btn--ghost" data-center>Center crop</button></div>
        </div>
        <p class="muted" style="margin:0">Drag on the picture to draw the crop area.</p>
        <div class="canvas-stage"><canvas data-canvas style="cursor:crosshair;touch-action:none"></canvas></div>
        <div class="row">
          <select class="select" data-fmt style="width:auto" aria-label="Format">
            <option value="same">Same format</option><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option>
          </select>
          <button type="button" class="btn btn--primary" data-run>Crop &amp; download</button>
        </div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const dropHost = $(panel, '[data-drop]');
  const work = $(panel, '[data-work]');
  const canvas = $(panel, '[data-canvas]');
  const ctx = canvas.getContext('2d');
  const ins = { x: $(panel, '[data-x]'), y: $(panel, '[data-y]'), w: $(panel, '[data-w]'), h: $(panel, '[data-h]') };
  let ratio = 0;
  let scale = 1; // canvas px per image px

  dropHost.appendChild(dropzone({ accept: 'image/*', title: 'Drop an image to crop', onFiles: (f) => load(f[0]) }));

  const W = () => img.naturalWidth, H = () => img.naturalHeight;
  const rect = () => {
    let x = Math.max(0, Math.floor(+ins.x.value || 0)), y = Math.max(0, Math.floor(+ins.y.value || 0));
    let w = Math.max(1, Math.floor(+ins.w.value || 1)), h = Math.max(1, Math.floor(+ins.h.value || 1));
    x = Math.min(x, W() - 1); y = Math.min(y, H() - 1);
    w = Math.min(w, W() - x); h = Math.min(h, H() - y);
    return { x, y, w, h };
  };
  const setRect = (r) => { ins.x.value = Math.round(r.x); ins.y.value = Math.round(r.y); ins.w.value = Math.round(r.w); ins.h.value = Math.round(r.h); draw(); };

  function center() {
    let w = W(), h = H();
    if (ratio) { if (w / h > ratio) w = h * ratio; else h = w / ratio; }
    setRect({ x: (W() - w) / 2, y: (H() - h) / 2, w, h });
  }

  function draw() {
    const r = rect();
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.rect(r.x * scale, r.y * scale, r.w * scale, r.h * scale);
    ctx.fill('evenodd');
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x * scale, r.y * scale, r.w * scale, r.h * scale);
  }

  async function load(f) {
    try {
      if (img) URL.revokeObjectURL(img.src);
      img = await loadImage(f);
      file = f;
      $(panel, '[data-name]').innerHTML = `${esc(f.name)} <span class="muted">· ${W()}×${H()} · ${formatBytes(f.size)}</span>`;
      scale = Math.min(1, 900 / W(), 460 / H());
      canvas.width = Math.round(W() * scale);
      canvas.height = Math.round(H() * scale);
      dropHost.hidden = true;
      work.hidden = false;
      setStatus(status, '');
      center();
    } catch (err) {
      setStatus(status, err.message, true);
    }
  }

  // Drag to select
  let start = null;
  const toImg = (e) => {
    const b = canvas.getBoundingClientRect();
    return { x: ((e.clientX - b.left) / b.width) * W(), y: ((e.clientY - b.top) / b.height) * H() };
  };
  canvas.addEventListener('pointerdown', (e) => { start = toImg(e); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!start) return;
    const p = toImg(e);
    let w = Math.abs(p.x - start.x), h = Math.abs(p.y - start.y);
    if (ratio) { if (w / Math.max(h, 1) > ratio) h = w / ratio; else w = h * ratio; }
    let x = p.x < start.x ? start.x - w : start.x;
    let y = p.y < start.y ? start.y - h : start.y;
    x = Math.max(0, x); y = Math.max(0, y);
    w = Math.min(w, W() - x); h = Math.min(h, H() - y);
    if (w >= 2 && h >= 2) setRect({ x, y, w, h });
  });
  canvas.addEventListener('pointerup', () => { start = null; });

  Object.values(ins).forEach((i) => i.addEventListener('input', draw));
  ins.w.addEventListener('input', () => { if (ratio) { ins.h.value = Math.round(+ins.w.value / ratio); draw(); } });
  ins.h.addEventListener('input', () => { if (ratio) { ins.w.value = Math.round(+ins.h.value * ratio); draw(); } });
  $(panel, '[data-ratios]').addEventListener('click', (e) => {
    const t = e.target.closest('[data-r]');
    if (!t) return;
    ratio = RATIOS[t.dataset.r];
    panel.querySelectorAll('[data-r]').forEach((x) => x.classList.toggle('is-active', x === t));
    center();
  });
  $(panel, '[data-center]').addEventListener('click', center);
  $(panel, '[data-reset]').addEventListener('click', () => { dropHost.hidden = false; work.hidden = true; });

  $(panel, '[data-run]').addEventListener('click', async () => {
    const r = rect();
    let fmt = $(panel, '[data-fmt]').value;
    if (fmt === 'same') fmt = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ? file.type : 'image/png';
    const c = document.createElement('canvas');
    c.width = r.w; c.height = r.h;
    const cx = c.getContext('2d');
    if (fmt === 'image/jpeg') { cx.fillStyle = '#fff'; cx.fillRect(0, 0, r.w, r.h); }
    cx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    try {
      const blob = await canvasToBlob(c, fmt, 0.92);
      download(blob, `${baseName(file.name)}-crop.${extFor(fmt)}`);
      setStatus(status, `Done: ${r.w}×${r.h}, ${formatBytes(blob.size)}.`);
    } catch (err) {
      setStatus(status, err.message, true);
    }
  });

  return { acceptFiles: (f) => load(f[0]) };
}
