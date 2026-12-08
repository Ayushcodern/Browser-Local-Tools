import { html, esc, dropzone, download, formatBytes, setStatus, loadImage, canvasToBlob, baseName, extFor, $ } from '../lib/ui.js';

export function mount(root) {
  let img = null;
  let file = null;
  let turns = 0; // quarter turns clockwise
  let flipH = false;
  let flipV = false;

  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div data-work hidden class="stack">
        <div class="file-row"><span class="name" data-name></span><button type="button" class="btn btn--ghost btn--sm" data-reset>Change image</button></div>
        <div class="row">
          <button type="button" class="btn btn--secondary" data-act="left">⟲ Rotate left</button>
          <button type="button" class="btn btn--secondary" data-act="right">⟳ Rotate right</button>
          <button type="button" class="btn btn--secondary" data-act="h">⇋ Flip horizontal</button>
          <button type="button" class="btn btn--secondary" data-act="v">⇅ Flip vertical</button>
          <button type="button" class="btn btn--ghost" data-act="undo">Reset</button>
        </div>
        <div class="canvas-stage"><canvas data-canvas></canvas></div>
        <div class="row">
          <select class="select" data-fmt style="width:auto" aria-label="Format">
            <option value="same">Same format</option><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option>
          </select>
          <button type="button" class="btn btn--primary" data-run>Download</button>
        </div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const dropHost = $(panel, '[data-drop]');
  const work = $(panel, '[data-work]');
  const preview = $(panel, '[data-canvas]');

  dropHost.appendChild(dropzone({ accept: 'image/*', title: 'Drop an image to rotate or flip', onFiles: (f) => load(f[0]) }));

  /** Draw the transformed image into `c` at the given scale. */
  function render(c, scale) {
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    const sideways = turns % 2 === 1;
    c.width = Math.round(sideways ? h : w);
    c.height = Math.round(sideways ? w : h);
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((turns * Math.PI) / 2);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
    return ctx;
  }
  const show = () => render(preview, Math.min(1, 460 / Math.max(img.naturalWidth, img.naturalHeight)));

  async function load(f) {
    try {
      if (img) URL.revokeObjectURL(img.src);
      img = await loadImage(f);
      file = f;
      turns = 0; flipH = flipV = false;
      $(panel, '[data-name]').innerHTML = `${esc(f.name)} <span class="muted">· ${img.naturalWidth}×${img.naturalHeight} · ${formatBytes(f.size)}</span>`;
      dropHost.hidden = true;
      work.hidden = false;
      setStatus(status, '');
      show();
    } catch (err) {
      setStatus(status, err.message, true);
    }
  }

  panel.querySelectorAll('[data-act]').forEach((b) =>
    b.addEventListener('click', () => {
      const a = b.dataset.act;
      // render() flips the image before rotating it, so when the image is turned sideways
      // a flip "as seen on screen" maps to the other axis.
      if (a === 'left') turns = (turns + 3) % 4;
      else if (a === 'right') turns = (turns + 1) % 4;
      else if (a === 'h') { if (turns % 2) flipV = !flipV; else flipH = !flipH; }
      else if (a === 'v') { if (turns % 2) flipH = !flipH; else flipV = !flipV; }
      else { turns = 0; flipH = flipV = false; }
      show();
    }),
  );
  $(panel, '[data-reset]').addEventListener('click', () => { dropHost.hidden = false; work.hidden = true; });

  $(panel, '[data-run]').addEventListener('click', async () => {
    let fmt = $(panel, '[data-fmt]').value;
    if (fmt === 'same') fmt = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ? file.type : 'image/png';
    const c = document.createElement('canvas');
    if (fmt === 'image/jpeg') {
      // JPEG has no transparency: paint white underneath.
      const tmp = document.createElement('canvas');
      render(tmp, 1);
      c.width = tmp.width; c.height = tmp.height;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(tmp, 0, 0);
    } else render(c, 1);
    try {
      const blob = await canvasToBlob(c, fmt, 0.92);
      download(blob, `${baseName(file.name)}-rotated.${extFor(fmt)}`);
      setStatus(status, `Done: ${c.width}×${c.height}, ${formatBytes(blob.size)}.`);
    } catch (err) {
      setStatus(status, err.message, true);
    }
  });

  return { acceptFiles: (f) => load(f[0]) };
}
