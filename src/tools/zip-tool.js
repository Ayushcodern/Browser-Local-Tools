import JSZip from 'jszip';
import { html, esc, dropzone, download, formatBytes, setStatus, $ } from '../lib/ui.js';

export function mount(root) {
  /** @type {File[]} */
  let toPack = [];
  let opened = null; // { zip, name, entries }

  const panel = html(`
    <div class="panel stack">
      <div class="tabs" role="group" aria-label="Mode">
        <button type="button" class="tab is-active" data-mode="create">Create ZIP</button>
        <button type="button" class="tab" data-mode="extract">Unzip</button>
      </div>

      <div data-for="create" class="stack">
        <div data-drop-create></div>
        <div class="file-list" data-pack-list></div>
        <div class="row">
          <input class="input" data-zipname value="archive.zip" style="max-width:260px" aria-label="ZIP file name" />
          <label class="check"><input type="checkbox" data-deflate checked> Compress files</label>
          <button type="button" class="btn btn--primary" data-pack disabled>Create ZIP</button>
        </div>
      </div>

      <div data-for="extract" class="stack" hidden>
        <div data-drop-extract></div>
        <div data-entries hidden class="stack">
          <div class="row-between"><span class="muted" data-zipinfo></span><button type="button" class="btn btn--primary btn--sm" data-all>Download all as files</button></div>
          <div class="table-wrap"><table class="table"><thead><tr><th>File</th><th>Size</th><th></th></tr></thead><tbody data-rows></tbody></table></div>
        </div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const packBtn = $(panel, '[data-pack]');

  const setMode = (mode) => {
    panel.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-active', x.dataset.mode === mode));
    panel.querySelectorAll('[data-for]').forEach((x) => { x.hidden = x.dataset.for !== mode; });
    setStatus(status, '');
  };
  panel.querySelectorAll('[data-mode]').forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));

  // ---- Create ----
  function addPack(files) { toPack.push(...files); renderPack(); }
  function renderPack() {
    $(panel, '[data-pack-list]').innerHTML = toPack.map((f, i) => `
      <div class="file-row"><span class="name">${esc(f.name)} <span class="muted">· ${formatBytes(f.size)}</span></span>
      <span class="acts"><button type="button" class="btn btn--ghost btn--sm" data-del="${i}" aria-label="Remove">✕</button></span></div>`).join('');
    packBtn.disabled = toPack.length === 0;
  }
  $(panel, '[data-drop-create]').appendChild(dropzone({ multiple: true, title: 'Drop files to put in a ZIP', onFiles: addPack }));
  $(panel, '[data-pack-list]').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) { toPack.splice(+b.dataset.del, 1); renderPack(); } });
  packBtn.addEventListener('click', async () => {
    packBtn.disabled = true;
    try {
      const zip = new JSZip();
      const used = new Map();
      for (const f of toPack) {
        const n = used.get(f.name) || 0;
        used.set(f.name, n + 1);
        zip.file(n ? f.name.replace(/(\.[^.]*)?$/, `-${n + 1}$1`) : f.name, f, { date: new Date(f.lastModified) });
      }
      const blob = await zip.generateAsync(
        { type: 'blob', compression: $(panel, '[data-deflate]').checked ? 'DEFLATE' : 'STORE', compressionOptions: { level: 6 } },
        (m) => setStatus(status, `Packing… ${m.percent.toFixed(0)}%`),
      );
      let name = $(panel, '[data-zipname]').value.trim() || 'archive.zip';
      if (!name.toLowerCase().endsWith('.zip')) name += '.zip';
      download(blob, name);
      setStatus(status, `Done: ${toPack.length} files, ${formatBytes(blob.size)}.`);
    } catch (err) {
      setStatus(status, `Could not create the ZIP: ${err.message}`, true);
    } finally {
      packBtn.disabled = toPack.length === 0;
    }
  });

  // ---- Extract ----
  async function openZip(files) {
    const f = files[0];
    setStatus(status, 'Reading ZIP…');
    try {
      const zip = await JSZip.loadAsync(f);
      const entries = Object.values(zip.files).filter((e) => !e.dir);
      opened = { zip, name: f.name, entries };
      $(panel, '[data-zipinfo]').textContent = `${f.name} · ${entries.length} files`;
      $(panel, '[data-rows]').innerHTML = entries.map((e, i) => `
        <tr><td>${esc(e.name)}</td><td>${formatBytes(e._data?.uncompressedSize ?? NaN)}</td>
        <td style="text-align:right"><button type="button" class="btn btn--ghost btn--sm" data-get="${i}">Download</button></td></tr>`).join('');
      $(panel, '[data-entries]').hidden = false;
      setStatus(status, '');
    } catch (err) {
      setStatus(status, `Cannot open this ZIP (it may be encrypted or damaged): ${err.message}`, true);
    }
  }
  const leaf = (path) => path.split('/').pop() || 'file';
  $(panel, '[data-drop-extract]').appendChild(dropzone({ accept: '.zip,application/zip', title: 'Drop a ZIP to open', onFiles: openZip }));
  $(panel, '[data-rows]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-get]');
    if (!b) return;
    const entry = opened.entries[+b.dataset.get];
    download(await entry.async('blob'), leaf(entry.name));
  });
  $(panel, '[data-all]').addEventListener('click', async () => {
    // Browsers may ask once to allow multiple downloads.
    for (const [i, entry] of opened.entries.entries()) {
      setStatus(status, `Saving ${i + 1} of ${opened.entries.length}…`);
      download(await entry.async('blob'), leaf(entry.name));
      await new Promise((r) => setTimeout(r, 250));
    }
    setStatus(status, `Saved ${opened.entries.length} files to your Downloads folder.`);
  });

  return {
    acceptFiles: (files) => {
      const isZip = files.length === 1 && /\.zip$/i.test(files[0].name);
      if (isZip) { setMode('extract'); openZip(files); } else addPack(files);
    },
  };
}
