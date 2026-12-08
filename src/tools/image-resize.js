import { html, esc, dropzone, formatBytes, setStatus, loadImage, canvasToBlob, baseName, extFor, downloadMany, $ } from '../lib/ui.js';

/**
 * Target size for one image.
 * px mode with one image: exact W×H. px mode with many: fit inside W×H, keeping ratio, never upscaling.
 */
export function targetSize(nw, nh, { mode, w, h, pct, fit }) {
  if (mode === 'pct') return [Math.max(1, Math.round((nw * pct) / 100)), Math.max(1, Math.round((nh * pct) / 100))];
  if (!fit) return [w, h];
  const s = Math.min(1, (w || Infinity) / nw, (h || Infinity) / nh);
  return [Math.max(1, Math.round(nw * s)), Math.max(1, Math.round(nh * s))];
}

export function mount(root) {
  /** @type {File[]} */
  let files = [];
  let img = null; // first image, used for the size inputs

  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div data-work hidden class="stack">
        <div class="file-row"><span class="name" data-name></span><button type="button" class="btn btn--ghost btn--sm" data-reset>Change images</button></div>
        <div class="tabs" role="group" aria-label="Resize mode">
          <button type="button" class="tab is-active" data-mode="px">Pixels</button>
          <button type="button" class="tab" data-mode="pct">Percentage</button>
        </div>
        <div class="stack" data-for="px">
          <div class="row" data-presets>
            <span class="muted">Quick:</span>
            <button type="button" class="btn btn--ghost btn--sm" data-preset="3840">4K (3840)</button>
            <button type="button" class="btn btn--ghost btn--sm" data-preset="1920">Full HD (1920)</button>
            <button type="button" class="btn btn--ghost btn--sm" data-preset="1280">1280</button>
            <button type="button" class="btn btn--ghost btn--sm" data-preset="800">800</button>
          </div>
          <div class="grid-3">
            <label class="field">Width (px)<input class="input" type="number" min="1" data-w /></label>
            <label class="field">Height (px)<input class="input" type="number" min="1" data-h /></label>
            <label class="check" style="align-self:end;padding-bottom:10px" data-lock-wrap><input type="checkbox" data-lock checked> Keep aspect ratio</label>
          </div>
        </div>
        <label class="field" data-for="pct" hidden>Scale: <span data-pv>50</span>%
          <input type="range" min="1" max="200" value="50" data-pct />
        </label>
        <div class="grid-3">
          <label class="field">Format
            <select class="select" data-fmt>
              <option value="same">Same as original</option>
              <option value="image/png">PNG</option>
              <option value="image/jpeg">JPEG</option>
              <option value="image/webp">WebP</option>
            </select>
          </label>
          <div class="field" style="justify-content:flex-end"><button type="button" class="btn btn--primary" data-run>Resize &amp; download</button></div>
        </div>
        <p class="muted" data-out style="margin:0"></p>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const dropHost = $(panel, '[data-drop]');
  const work = $(panel, '[data-work]');
  const wIn = $(panel, '[data-w]');
  const hIn = $(panel, '[data-h]');
  const runBtn = $(panel, '[data-run]');
  let mode = 'px';

  dropHost.appendChild(dropzone({ accept: 'image/*', multiple: true, title: 'Drop images to resize', sub: 'One image, or a batch at once', onFiles: load }));

  const batch = () => files.length > 1;
  const opts = () => ({ mode, w: Math.floor(+wIn.value) || 0, h: Math.floor(+hIn.value) || 0, pct: +$(panel, '[data-pct]').value, fit: batch() });

  async function load(list) {
    const imgs = list.filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) { setStatus(status, 'Those are not images.', true); return; }
    try {
      if (img) URL.revokeObjectURL(img.src);
      img = await loadImage(imgs[0]);
      files = imgs;
      $(panel, '[data-name]').innerHTML = batch()
        ? `${imgs.length} images <span class="muted">· ${formatBytes(imgs.reduce((n, f) => n + f.size, 0))} total</span>`
        : `${esc(imgs[0].name)} <span class="muted">· ${img.naturalWidth}×${img.naturalHeight} · ${formatBytes(imgs[0].size)}</span>`;
      wIn.value = batch() ? 1920 : img.naturalWidth;
      hIn.value = batch() ? '' : img.naturalHeight;
      hIn.placeholder = batch() ? 'Any' : '';
      $(panel, '[data-lock-wrap]').hidden = batch();
      runBtn.textContent = batch() ? `Resize all ${imgs.length} & download ZIP` : 'Resize & download';
      dropHost.hidden = true;
      work.hidden = false;
      setStatus(status, '');
      updateOut();
    } catch (err) {
      setStatus(status, err.message, true);
    }
  }

  function updateOut() {
    const o = opts();
    if (batch()) {
      $(panel, '[data-out]').textContent = mode === 'pct'
        ? `Each image is scaled to ${o.pct}%.`
        : `Each image is shrunk to fit inside ${o.w || 'any'} × ${o.h || 'any'} px, keeping its shape. Smaller images are not enlarged.`;
    } else {
      const [w, h] = targetSize(img.naturalWidth, img.naturalHeight, o);
      $(panel, '[data-out]').textContent = `Output: ${w}×${h} px`;
    }
  }

  const ratio = () => img.naturalWidth / img.naturalHeight;
  const locked = () => !batch() && $(panel, '[data-lock]').checked;
  wIn.addEventListener('input', () => { if (locked() && +wIn.value > 0) hIn.value = Math.max(1, Math.round(+wIn.value / ratio())); updateOut(); });
  hIn.addEventListener('input', () => { if (locked() && +hIn.value > 0) wIn.value = Math.max(1, Math.round(+hIn.value * ratio())); updateOut(); });
  $(panel, '[data-presets]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    wIn.value = b.dataset.preset;
    if (batch()) hIn.value = '';
    wIn.dispatchEvent(new Event('input'));
  });
  $(panel, '[data-pct]').addEventListener('input', (e) => { $(panel, '[data-pv]').textContent = e.target.value; updateOut(); });
  panel.querySelectorAll('[data-mode]').forEach((t) =>
    t.addEventListener('click', () => {
      mode = t.dataset.mode;
      panel.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-active', x === t));
      $(panel, '[data-for="px"]').hidden = mode !== 'px';
      $(panel, '[data-for="pct"]').hidden = mode !== 'pct';
      updateOut();
    }),
  );
  $(panel, '[data-reset]').addEventListener('click', () => { dropHost.hidden = false; work.hidden = true; setStatus(status, ''); });

  runBtn.addEventListener('click', async () => {
    const o = opts();
    if (mode === 'px' && !batch() && !(o.w >= 1 && o.h >= 1)) { setStatus(status, 'Enter a width and height.', true); return; }
    if (mode === 'px' && batch() && !o.w && !o.h) { setStatus(status, 'Enter a maximum width or height.', true); return; }
    runBtn.disabled = true;
    try {
      const outputs = [];
      for (const [i, f] of files.entries()) {
        setStatus(status, `Resizing ${i + 1} of ${files.length}…`);
        const im = i === 0 ? img : await loadImage(f);
        const [w, h] = targetSize(im.naturalWidth, im.naturalHeight, o);
        if (w > 16384 || h > 16384) throw new Error(`${f.name}: ${w}×${h} is larger than browsers allow (16384 px)`);
        let fmt = $(panel, '[data-fmt]').value;
        if (fmt === 'same') fmt = ['image/png', 'image/jpeg', 'image/webp'].includes(f.type) ? f.type : 'image/png';
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        if (fmt === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(im, 0, 0, w, h);
        if (i !== 0) URL.revokeObjectURL(im.src);
        outputs.push({ name: `${baseName(f.name)}-${w}x${h}.${extFor(fmt)}`, data: await canvasToBlob(c, fmt, 0.9) });
      }
      await downloadMany(outputs, 'resized-images.zip');
      const total = outputs.reduce((n, x) => n + x.data.size, 0);
      setStatus(status, `Done: ${outputs.length} image${outputs.length === 1 ? '' : 's'}, ${formatBytes(total)}.`);
    } catch (err) {
      setStatus(status, err.message, true);
    } finally {
      runBtn.disabled = false;
    }
  });

  return { acceptFiles: load };
}
