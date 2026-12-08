import { html, setStatus, copyText, download, $ } from '../lib/ui.js';

/** Index of the first character where `text` stops being valid JSON (-1 if valid). */
export function findJsonError(text) {
  let i = 0;
  const fail = () => { throw i; };
  const ws = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i++; };
  const lit = (word) => { if (text.startsWith(word, i)) i += word.length; else fail(); };
  const str = () => {
    i++;
    while (i < text.length && text[i] !== '"') {
      if (text[i] === '\\') {
        i++;
        if (text[i] === 'u') { if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 1, i + 5))) fail(); i += 5; }
        else if ('"\\/bfnrt'.includes(text[i]) && i < text.length) i++;
        else fail();
      } else if (text.charCodeAt(i) < 0x20) fail();
      else i++;
    }
    if (text[i] !== '"') fail();
    i++;
  };
  const num = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (!m) fail();
    i += m[0].length;
  };
  const value = () => {
    ws();
    const c = text[i];
    if (c === '{') {
      i++; ws();
      if (text[i] === '}') { i++; return; }
      for (;;) {
        ws(); if (text[i] !== '"') fail(); str(); ws();
        if (text[i] !== ':') fail(); i++; value(); ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === '}') { i++; return; }
        fail();
      }
    } else if (c === '[') {
      i++; ws();
      if (text[i] === ']') { i++; return; }
      for (;;) {
        value(); ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === ']') { i++; return; }
        fail();
      }
    } else if (c === '"') str();
    else if (c === 't') lit('true');
    else if (c === 'f') lit('false');
    else if (c === 'n') lit('null');
    else num();
  };
  try {
    value(); ws();
    return i < text.length ? i : -1;
  } catch (pos) {
    return typeof pos === 'number' ? pos : 0;
  }
}

/** Turn a JSON.parse error into a message with line and column. */
export function describeJsonError(text, err) {
  const msg = String(err.message || err).replace(/^JSON\.parse: /, '').replace(/, ".*" is not valid JSON$/s, '');
  const p = findJsonError(text);
  if (p < 0) return msg;
  const before = text.slice(0, p).split('\n');
  const near = text.slice(p, p + 20).split('\n')[0];
  return `${msg} at line ${before.length}, column ${before[before.length - 1].length + 1}${near ? ` (near "${near}")` : ' (unexpected end)'}`;
}

const sortKeys = (v) =>
  Array.isArray(v) ? v.map(sortKeys)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]))
      : v;

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <textarea class="textarea mono" rows="12" data-in placeholder='Paste JSON, e.g. {"name":"DEB","tools":16}'></textarea>
      <div class="row-between">
        <div class="row">
          <label class="field" style="flex-direction:row;align-items:center;gap:8px">Indent
            <select class="select" data-indent style="width:auto">
              <option value="2">2 spaces</option><option value="4">4 spaces</option><option value="tab">Tab</option>
            </select>
          </label>
          <label class="check"><input type="checkbox" data-sort> Sort keys A-Z</label>
        </div>
        <div class="row">
          <button type="button" class="btn btn--secondary" data-min>Minify</button>
          <button type="button" class="btn btn--primary" data-fmt>Format</button>
        </div>
      </div>
      <div class="status" data-status></div>
      <div data-result hidden class="stack">
        <pre class="code-pre" data-out></pre>
        <div class="row">
          <button type="button" class="btn btn--secondary btn--sm" data-copy>Copy</button>
          <button type="button" class="btn btn--ghost btn--sm" data-dl>Download .json</button>
        </div>
      </div>
    </div>`);
  root.appendChild(panel);
  const input = $(panel, '[data-in]');
  const status = $(panel, '[data-status]');
  const out = $(panel, '[data-out]');
  let last = '';

  function run(minify) {
    const text = input.value.trim();
    if (!text) { setStatus(status, 'Paste some JSON first.', true); return; }
    let value;
    try {
      value = JSON.parse(text);
    } catch (err) {
      $(panel, '[data-result]').hidden = true;
      setStatus(status, `Invalid JSON: ${describeJsonError(text, err)}`, true);
      return;
    }
    if ($(panel, '[data-sort]').checked) value = sortKeys(value);
    const ind = $(panel, '[data-indent]').value;
    last = minify ? JSON.stringify(value) : JSON.stringify(value, null, ind === 'tab' ? '\t' : +ind);
    out.textContent = last;
    $(panel, '[data-result]').hidden = false;
    setStatus(status, `Valid JSON · ${last.length.toLocaleString()} characters`);
  }

  $(panel, '[data-fmt]').addEventListener('click', () => run(false));
  $(panel, '[data-min]').addEventListener('click', () => run(true));
  $(panel, '[data-copy]').addEventListener('click', () => copyText(last));
  $(panel, '[data-dl]').addEventListener('click', () => download(last, 'formatted.json', 'application/json'));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run(false); });

  const acceptText = (t) => { input.value = t; run(false); };
  return {
    acceptText,
    acceptFiles: async (files) => acceptText(await files[0].text()),
  };
}
