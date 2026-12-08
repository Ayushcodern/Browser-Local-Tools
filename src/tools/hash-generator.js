import { html, esc, setStatus, copyText, dropzone, formatBytes, $ } from '../lib/ui.js';

const ALGOS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];

export async function digestHex(algo, bytes) {
  const buf = await crypto.subtle.digest(algo, bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div class="tabs" role="group" aria-label="Input">
        <button type="button" class="tab is-active" data-mode="text">Text</button>
        <button type="button" class="tab" data-mode="file">File</button>
      </div>
      <textarea class="textarea mono" rows="5" data-in data-for="text" placeholder="Text to hash (UTF-8)"></textarea>
      <div data-for="file" hidden data-drop></div>
      <p class="muted" data-fileinfo style="margin:0" hidden></p>
      <div class="table-wrap"><table class="table"><tbody data-rows></tbody></table></div>
      <label class="field">Compare with a checksum you were given (optional)
        <input class="input mono" data-cmp placeholder="Paste expected hash" />
      </label>
      <div class="status" data-status></div>
      <p class="muted" style="margin:0">MD5 is not offered because browsers do not include it; use SHA-256 to verify downloads.</p>
    </div>`);
  root.appendChild(panel);
  const input = $(panel, '[data-in]');
  const rowsEl = $(panel, '[data-rows]');
  const status = $(panel, '[data-status]');
  let hashes = {};

  function render() {
    rowsEl.innerHTML = ALGOS.map((a) => `
      <tr><th style="width:110px">${a}</th><td class="mono" style="word-break:break-all">${esc(hashes[a] || '')}</td>
      <td style="width:80px;text-align:right">${hashes[a] ? `<button type="button" class="btn btn--ghost btn--sm" data-copy="${a}">Copy</button>` : ''}</td></tr>`).join('');
    compare();
  }
  function compare() {
    const want = $(panel, '[data-cmp]').value.trim().toLowerCase().replace(/\s+/g, '');
    if (!want) { setStatus(status, ''); return; }
    const hit = ALGOS.find((a) => hashes[a] === want);
    setStatus(status, hit ? `✓ Match: this is the correct ${hit} hash.` : '✗ No match. The file or text is different from what you expected.', !hit);
  }
  async function hashBytes(bytes) {
    const out = {};
    for (const a of ALGOS) out[a] = await digestHex(a, bytes);
    hashes = out;
    render();
  }

  input.addEventListener('input', () => hashBytes(new TextEncoder().encode(input.value)));
  $(panel, '[data-cmp]').addEventListener('input', compare);
  rowsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) copyText(hashes[b.dataset.copy]); });

  async function hashFile(files) {
    const f = files[0];
    const info = $(panel, '[data-fileinfo]');
    info.hidden = false;
    info.textContent = `Hashing ${f.name} (${formatBytes(f.size)})…`;
    try {
      await hashBytes(await f.arrayBuffer());
      info.textContent = `${f.name} · ${formatBytes(f.size)}`;
    } catch (err) {
      info.textContent = `Could not read ${f.name}: ${err.message}`;
    }
  }
  $(panel, '[data-drop]').appendChild(dropzone({ title: 'Drop a file to hash', sub: 'For checking downloads against a published checksum', onFiles: hashFile }));

  const setMode = (m) => {
    panel.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-active', x.dataset.mode === m));
    panel.querySelectorAll('[data-for]').forEach((x) => { x.hidden = x.dataset.for !== m; });
    $(panel, '[data-fileinfo]').hidden = m !== 'file' || !$(panel, '[data-fileinfo]').textContent;
    hashes = {};
    render();
    if (m === 'text' && input.value) input.dispatchEvent(new Event('input'));
  };
  panel.querySelectorAll('[data-mode]').forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));
  render();

  return {
    acceptText: (t) => { input.value = t; input.dispatchEvent(new Event('input')); },
    acceptFiles: (f) => { setMode('file'); hashFile(f); },
  };
}
