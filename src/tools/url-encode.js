import { html, esc, setStatus, copyText, $ } from '../lib/ui.js';

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <textarea class="textarea mono" rows="6" data-in placeholder="Text to encode, or an encoded string / full URL to decode"></textarea>
      <div class="row-between">
        <label class="check"><input type="checkbox" data-full> Keep URL characters (: / ? & =) — encodeURI</label>
        <div class="row">
          <button type="button" class="btn btn--secondary" data-dec>Decode</button>
          <button type="button" class="btn btn--primary" data-enc>Encode</button>
        </div>
      </div>
      <div class="status" data-status></div>
      <div data-result hidden class="stack">
        <pre class="code-pre" data-out></pre>
        <div class="row"><button type="button" class="btn btn--secondary btn--sm" data-copy>Copy</button></div>
      </div>
      <div data-params hidden></div>
    </div>`);
  root.appendChild(panel);
  const input = $(panel, '[data-in]');
  const status = $(panel, '[data-status]');
  const show = (t) => { $(panel, '[data-out]').textContent = t; $(panel, '[data-result]').hidden = false; };

  function params(text) {
    const host = $(panel, '[data-params]');
    let search = '';
    try { search = new URL(text.trim()).search; } catch { if (/^[?]?[^\s=&]+=[^\s]*/.test(text.trim())) search = text.trim(); }
    const entries = [...new URLSearchParams(search)];
    host.hidden = !entries.length;
    host.innerHTML = entries.length
      ? `<p class="muted" style="margin:0 0 6px">Query parameters</p><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Value</th></tr></thead><tbody>${entries
        .map(([k, v]) => `<tr><td class="mono">${esc(k)}</td><td class="mono">${esc(v)}</td></tr>`).join('')}</tbody></table></div>`
      : '';
  }

  $(panel, '[data-enc]').addEventListener('click', () => {
    show($(panel, '[data-full]').checked ? encodeURI(input.value) : encodeURIComponent(input.value));
    setStatus(status, '');
    $(panel, '[data-params]').hidden = true;
  });
  $(panel, '[data-dec]').addEventListener('click', () => {
    try {
      show(decodeURIComponent(input.value.replace(/\+/g, ' ')));
      setStatus(status, '');
      params(input.value);
    } catch {
      setStatus(status, 'This contains a broken % sequence and cannot be decoded.', true);
    }
  });
  $(panel, '[data-copy]').addEventListener('click', () => copyText($(panel, '[data-out]').textContent));
  return { acceptText: (t) => { input.value = t; } };
}
