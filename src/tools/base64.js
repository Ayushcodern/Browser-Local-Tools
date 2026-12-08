import { html, esc, setStatus, copyText, download, dropzone, formatBytes, $ } from '../lib/ui.js';

export function bytesToBase64(bytes, urlSafe = false) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const b64 = btoa(bin);
  return urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
}

export function base64ToBytes(text) {
  let s = text.trim().replace(/^data:[^,]*,/, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('This is not valid Base64');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div class="tabs" role="group" aria-label="Mode">
        <button type="button" class="tab is-active" data-mode="text">Text</button>
        <button type="button" class="tab" data-mode="file">File</button>
      </div>

      <div data-for="text" class="stack">
        <textarea class="textarea mono" rows="7" data-in placeholder="Text to encode, or Base64 to decode"></textarea>
        <div class="row-between">
          <label class="check"><input type="checkbox" data-url> URL-safe (- and _ , no padding)</label>
          <div class="row">
            <button type="button" class="btn btn--secondary" data-dec>Decode</button>
            <button type="button" class="btn btn--primary" data-enc>Encode</button>
          </div>
        </div>
        <div data-result hidden class="stack">
          <pre class="code-pre" data-out></pre>
          <div class="row"><button type="button" class="btn btn--secondary btn--sm" data-copy>Copy</button><button type="button" class="btn btn--ghost btn--sm" data-use>Use as input</button></div>
        </div>
      </div>

      <div data-for="file" class="stack" hidden>
        <div data-drop></div>
        <div data-file-out hidden class="stack">
          <p class="muted" data-file-info style="margin:0"></p>
          <pre class="code-pre" data-b64></pre>
          <div class="row">
            <button type="button" class="btn btn--secondary btn--sm" data-copy-b64>Copy Base64</button>
            <button type="button" class="btn btn--secondary btn--sm" data-copy-url>Copy data URL</button>
          </div>
        </div>
        <label class="field">Or paste Base64 to turn back into a file
          <textarea class="textarea mono" rows="4" data-b64-in placeholder="Base64 or data:... URL"></textarea>
        </label>
        <div class="row">
          <input class="input" data-fname value="decoded.bin" style="max-width:260px" aria-label="File name" />
          <button type="button" class="btn btn--primary" data-to-file>Download file</button>
        </div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const input = $(panel, '[data-in]');
  const out = $(panel, '[data-out]');
  let fileB64 = '';
  let fileMime = '';

  panel.querySelectorAll('[data-mode]').forEach((t) =>
    t.addEventListener('click', () => {
      panel.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-active', x === t));
      panel.querySelectorAll('[data-for]').forEach((x) => { x.hidden = x.dataset.for !== t.dataset.mode; });
      setStatus(status, '');
    }),
  );

  function show(text) { out.textContent = text; $(panel, '[data-result]').hidden = false; }
  $(panel, '[data-enc]').addEventListener('click', () => {
    show(bytesToBase64(new TextEncoder().encode(input.value), $(panel, '[data-url]').checked));
    setStatus(status, '');
  });
  $(panel, '[data-dec]').addEventListener('click', () => {
    try {
      const bytes = base64ToBytes(input.value);
      try {
        show(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        setStatus(status, '');
      } catch {
        $(panel, '[data-result]').hidden = true;
        setStatus(status, `This decodes to ${formatBytes(bytes.length)} of binary data, not text. Use the File tab to download it.`, true);
      }
    } catch (err) {
      setStatus(status, err.message, true);
    }
  });
  $(panel, '[data-copy]').addEventListener('click', () => copyText(out.textContent));
  $(panel, '[data-use]').addEventListener('click', () => { input.value = out.textContent; });

  async function encodeFile(files) {
    const f = files[0];
    if (f.size > 50 * 1024 * 1024) { setStatus(status, 'Files over 50 MB are too large to show as Base64.', true); return; }
    fileB64 = bytesToBase64(new Uint8Array(await f.arrayBuffer()));
    fileMime = f.type || 'application/octet-stream';
    $(panel, '[data-file-info]').innerHTML = `${esc(f.name)} · ${formatBytes(f.size)} → ${formatBytes(fileB64.length)} of Base64`;
    const b64Out = $(panel, '[data-b64]');
    b64Out.textContent = fileB64.length > 200_000 ? `${fileB64.slice(0, 200_000)}… (truncated in view; Copy gets all of it)` : fileB64;
    $(panel, '[data-file-out]').hidden = false;
    setStatus(status, '');
  }
  $(panel, '[data-drop]').appendChild(dropzone({ title: 'Drop a file to encode', onFiles: encodeFile }));
  $(panel, '[data-copy-b64]').addEventListener('click', () => copyText(fileB64));
  $(panel, '[data-copy-url]').addEventListener('click', () => copyText(`data:${fileMime};base64,${fileB64}`));
  $(panel, '[data-to-file]').addEventListener('click', () => {
    try {
      const raw = $(panel, '[data-b64-in]').value;
      const mime = raw.match(/^data:([^;,]+)/)?.[1] || 'application/octet-stream';
      download(base64ToBytes(raw), $(panel, '[data-fname]').value.trim() || 'decoded.bin', mime);
      setStatus(status, '');
    } catch (err) {
      setStatus(status, err.message, true);
    }
  });

  return {
    acceptText: (t) => { input.value = t; },
    acceptFiles: (files) => { panel.querySelector('[data-mode="file"]').click(); encodeFile(files); },
  };
}
