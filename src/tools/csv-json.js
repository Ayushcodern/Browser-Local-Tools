import { html, esc, setStatus, copyText, download, dropzone, $ } from '../lib/ui.js';

/** RFC 4180 CSV parser: quoted fields, "" escapes, newlines inside quotes. */
export function parseCsv(text, delimiter = ',') {
  const rows = [];
  let row = [];
  let field = '';
  let i = 0;
  let quoted = false;
  if (text.charCodeAt(0) === 0xfeff) i = 1; // BOM
  for (; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delimiter) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (quoted) throw new Error('A quoted field is never closed');
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export function detectDelimiter(text) {
  const head = text.split(/\r?\n/).slice(0, 5).join('\n');
  const counts = [',', ';', '\t', '|'].map((d) => [d, head.split(d).length]);
  return counts.sort((a, b) => b[1] - a[1])[0][0];
}

const typed = (v) => {
  if (v === '') return '';
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(v)) return Number(v);
  if (v === 'true' || v === 'false') return v === 'true';
  if (v === 'null') return null;
  return v;
};

export function csvToJson(text, { header = true, types = true, delimiter } = {}) {
  const rows = parseCsv(text, delimiter || detectDelimiter(text)).filter((r) => !(r.length === 1 && r[0] === ''));
  const conv = types ? typed : (v) => v;
  if (!header) return rows.map((r) => r.map(conv));
  const [head = [], ...body] = rows;
  const keys = head.map((k, i) => k.trim() || `column${i + 1}`);
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, conv(r[i] ?? '')])));
}

const csvCell = (v, d) => {
  const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /["\r\n]/.test(s) || s.includes(d) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function jsonToCsv(data, delimiter = ',') {
  const arr = Array.isArray(data) ? data : [data];
  if (arr.every((r) => Array.isArray(r))) return arr.map((r) => r.map((v) => csvCell(v, delimiter)).join(delimiter)).join('\r\n');
  if (!arr.every((r) => r && typeof r === 'object')) throw new Error('JSON must be an array of objects or an array of arrays');
  const keys = [...new Set(arr.flatMap((r) => Object.keys(r)))];
  return [keys.map((k) => csvCell(k, delimiter)).join(delimiter), ...arr.map((r) => keys.map((k) => csvCell(r[k], delimiter)).join(delimiter))].join('\r\n');
}

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div class="tabs" role="group" aria-label="Direction">
        <button type="button" class="tab is-active" data-mode="c2j">CSV → JSON</button>
        <button type="button" class="tab" data-mode="j2c">JSON → CSV</button>
      </div>
      <div data-drop></div>
      <textarea class="textarea mono" rows="9" data-in placeholder="Paste CSV here, or drop a .csv file above"></textarea>
      <div class="row-between">
        <div class="check-row" data-c2j-opts>
          <label class="check"><input type="checkbox" data-header checked> First row is headers</label>
          <label class="check"><input type="checkbox" data-types checked> Detect numbers and true/false</label>
        </div>
        <label class="field" style="flex-direction:row;align-items:center;gap:8px">Separator
          <select class="select" data-delim style="width:auto">
            <option value="">Auto</option><option value=",">Comma</option><option value=";">Semicolon</option><option value="\t">Tab</option><option value="|">Pipe</option>
          </select>
        </label>
        <button type="button" class="btn btn--primary" data-run>Convert</button>
      </div>
      <div class="status" data-status></div>
      <div data-result hidden class="stack">
        <div class="table-wrap" data-table style="max-height:320px;overflow:auto"></div>
        <pre class="code-pre" data-out></pre>
        <div class="row">
          <button type="button" class="btn btn--secondary btn--sm" data-copy>Copy</button>
          <button type="button" class="btn btn--ghost btn--sm" data-dl>Download</button>
        </div>
      </div>
    </div>`);
  root.appendChild(panel);
  const input = $(panel, '[data-in]');
  const status = $(panel, '[data-status]');
  let mode = 'c2j';
  let output = '';

  $(panel, '[data-drop]').appendChild(dropzone({ accept: '.csv,.tsv,.txt,.json', title: 'Drop a CSV or JSON file', onFiles: async (f) => { input.value = await f[0].text(); if (/\.json$/i.test(f[0].name)) setMode('j2c'); run(); } }));

  function setMode(m) {
    mode = m;
    panel.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-active', x.dataset.mode === m));
    $(panel, '[data-c2j-opts]').hidden = m !== 'c2j';
    input.placeholder = m === 'c2j' ? 'Paste CSV here, or drop a .csv file above' : 'Paste a JSON array, e.g. [{"name":"A","qty":2}]';
  }
  panel.querySelectorAll('[data-mode]').forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));

  function table(rows) {
    const list = rows.slice(0, 100);
    if (!list.length) return '';
    const keys = Array.isArray(list[0]) ? list[0].map((_, i) => `#${i + 1}`) : [...new Set(list.flatMap((r) => Object.keys(r)))];
    const cell = (v) => esc(v === null ? 'null' : typeof v === 'object' ? JSON.stringify(v) : String(v));
    return `<table class="table"><thead><tr>${keys.map((k) => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>${list
      .map((r) => `<tr>${keys.map((k, i) => `<td>${cell(Array.isArray(r) ? r[i] ?? '' : r[k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function run() {
    const delim = $(panel, '[data-delim]').value.replace('\\t', '\t');
    try {
      let rows;
      if (mode === 'c2j') {
        rows = csvToJson(input.value, { header: $(panel, '[data-header]').checked, types: $(panel, '[data-types]').checked, delimiter: delim });
        output = JSON.stringify(rows, null, 2);
      } else {
        rows = JSON.parse(input.value);
        output = jsonToCsv(rows, delim || ',');
        rows = Array.isArray(rows) ? rows : [rows];
      }
      $(panel, '[data-table]').innerHTML = table(rows);
      $(panel, '[data-out]').textContent = output;
      $(panel, '[data-result]').hidden = false;
      setStatus(status, `${rows.length} row${rows.length === 1 ? '' : 's'}${rows.length > 100 ? ' (table shows the first 100)' : ''}`);
    } catch (err) {
      $(panel, '[data-result]').hidden = true;
      setStatus(status, err.message, true);
    }
  }
  $(panel, '[data-run]').addEventListener('click', run);
  $(panel, '[data-copy]').addEventListener('click', () => copyText(output));
  $(panel, '[data-dl]').addEventListener('click', () => (mode === 'c2j' ? download(output, 'data.json', 'application/json') : download('\ufeff' + output, 'data.csv', 'text/csv')));

  return {
    acceptText: (t) => { input.value = t; if (/^\s*[[{]/.test(t)) setMode('j2c'); run(); },
    acceptFiles: async (f) => { input.value = await f[0].text(); if (/\.json$/i.test(f[0].name)) setMode('j2c'); run(); },
  };
}
