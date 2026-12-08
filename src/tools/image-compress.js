import { html, esc, dropzone, formatBytes, setStatus, loadImage, canvasToBlob, baseName, extFor, downloadMany, $ } from '../lib/ui.js';

/** Encode one image with the given settings. Returns a Blob. */
async function encode(img, { fmt, q, maxW }) {
  const scale = maxW > 0 && maxW < img.naturalWidth ? maxW / img.naturalWidth : 1;
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  const ctx = c.getContext('2d');
  if (fmt === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return { blob: await canvasToBlob(c, fmt, q), w: c.width, h: c.height };
}

export function mount(root) {
  /** @type {File[]} */
  let files = [];
  let preview = null; // { img, file }
  let previewUrl = null;
  let timer = 0;

  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div data-work hidden class="stack">
        <div class="file-row"><span class="name" data-name></span><button type="button" class="btn btn--ghost btn--sm" data-reset>Change images</button></div>
        <div class="grid-3">
          <label class="field">Format
            <select class="select" data-fmt>
              <option value="image/jpeg">JPEG (photos)</option>
              <option value="image/webp">WebP (smallest)</option>
              <option value="keep">Keep each file's format</option>
            </select>
          </label>
          <label class="field">Quality: <span data-qv>75</span>%
            <input type="range" min="10" max="100" value="75" data-q />
          </label>
          <label class="field">Max width (px, optional)
            <input class="input" type="number" min="1" placeholder="Keep original" data-maxw />
          </label>
        </div>
        <div class="stats" data-stats></div>
        <div class="canvas-stage"><img alt="Compressed preview" data-preview /></div>
        <div class="row">
          <button type="button" class="btn btn--primary" data-dl disabled>Download</button>
          <span class="muted" data-note></span>
        </div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const dropHost = $(panel, '[data-drop]');
  const work = $(panel, '[data-work]');
  const dlBtn = $(panel, '[data-dl]');

  dropHost.appendChild(dropzone({ accept: 'image/*', multiple: true, title: 'Drop images to compress', sub: 'One or many. The first one is previewed.', onFiles: load }));

  const settings = (file) => {
    let fmt = $(panel, '[data-fmt]').value;
    if (fmt === 'keep') fmt = ['image/jpeg', 'image/webp', 'image/png'].includes(file.type) ? file.type : 'image/jpeg';
    return { fmt, q: +$(panel, '[data-q]').value / 100, maxW: Math.floor(+$(panel, '[data-maxw]').value) || 0 };
  };

  async function load(list) {
    const imgs = list.filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) { setStatus(status, 'Those are not images.', true); return; }
    try {
      if (preview) URL.revokeObjectURL(preview.img.src);
      files = imgs;
      preview = { img: await loadImage(imgs[0]), file: imgs[0] };
      const total = imgs.reduce((n, f) => n + f.size, 0);
      $(panel, '[data-name]').innerHTML = imgs.length === 1
        ? `${esc(imgs[0].name)} <span class="muted">· ${preview.img.naturalWidth}×${preview.img.naturalHeight} · ${formatBytes(total)}</span>`
        : `${imgs.length} images <span class="muted">· ${formatBytes(total)} total · previewing ${esc(imgs[0].name)}</span>`;
      dlBtn.textContent = imgs.length === 1 ? 'Download' : `Compress all ${imgs.length} & download ZIP`;
      dropHost.hidden = true;
      work.hidden = false;
      setStatus(status, '');
      update();
    } catch (err) {
      setStatus(status, err.message, true);
    }
  }

  async function update() {
    const { img, file } = preview;
    let r;
    try { r = await encode(img, settings(file)); } catch (err) { setStatus(status, err.message, true); return; }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(r.blob);
    $(panel, '[data-preview]').src = previewUrl;
    const smaller = r.blob.size < file.size;
    $(panel, '[data-stats]').innerHTML = `
      <div class="stat"><span>Original</span><strong>${formatBytes(file.size)}</strong></div>
      <div class="stat"><span>Compressed</span><strong>${formatBytes(r.blob.size)}</strong></div>
      <div class="stat"><span>Saved</span><strong>${smaller ? ((1 - r.blob.size / file.size) * 100).toFixed(1) + '%' : 'none'}</strong></div>
      <div class="stat"><span>Size</span><strong>${r.w}×${r.h}</strong></div>`;
    $(panel, '[data-note]').textContent = smaller ? '' : 'This setting makes the file bigger, so the original will be kept.';
    dlBtn.disabled = false;
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(update, 150); };

  $(panel, '[data-q]').addEventListener('input', (e) => { $(panel, '[data-qv]').textContent = e.target.value; schedule(); });
  $(panel, '[data-fmt]').addEventListener('change', schedule);
  $(panel, '[data-maxw]').addEventListener('input', schedule);
  $(panel, '[data-reset]').addEventListener('click', () => { dropHost.hidden = false; work.hidden = true; setStatus(status, ''); });

  dlBtn.addEventListener('click', async () => {
    dlBtn.disabled = true;
    const outputs = [];
    let before = 0, after = 0, kept = 0;
    try {
      for (const [i, f] of files.entries()) {
        setStatus(status, `Compressing ${i + 1} of ${files.length}…`);
        const img = i === 0 ? preview.img : await loadImage(f);
        const s = settings(f);
        const { blob } = await encode(img, s);
        if (i !== 0) URL.revokeObjectURL(img.src);
        before += f.size;
        // Never hand back a bigger file than the user gave us.
        if (blob.size >= f.size && !s.maxW) { outputs.push({ name: f.name, data: f }); after += f.size; kept++; }
        else { outputs.push({ name: `${baseName(f.name)}-compressed.${extFor(s.fmt)}`, data: blob }); after += blob.size; }
      }
      await downloadMany(outputs, 'compressed-images.zip');
      setStatus(status, `Done: ${formatBytes(before)} → ${formatBytes(after)} (${((1 - after / before) * 100).toFixed(0)}% smaller)${kept ? `. ${kept} already-small file${kept === 1 ? ' was' : 's were'} kept as is` : ''}.`);
    } catch (err) {
      setStatus(status, `Compression failed: ${err.message}`, true);
    } finally {
      dlBtn.disabled = false;
    }
  });

  return { acceptFiles: load };
}
