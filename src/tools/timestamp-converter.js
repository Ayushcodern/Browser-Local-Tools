import { html, esc, setStatus, copyText, $ } from '../lib/ui.js';

/** Parse a Unix timestamp; numbers with 13+ digits are treated as milliseconds. */
export function parseTimestamp(text) {
  const s = text.trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error('Enter a number like 1700000000');
  const n = Number(s);
  const digits = s.replace(/^-/, '').split('.')[0].length;
  const ms = digits >= 16 ? n / 1000 : digits >= 13 ? n : n * 1000; // µs, ms or s
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) throw new Error('That timestamp is out of range');
  return { date: d, unit: digits >= 16 ? 'microseconds' : digits >= 13 ? 'milliseconds' : 'seconds' };
}

function relative(d) {
  const s = (d.getTime() - Date.now()) / 1000;
  const units = [['year', 31557600], ['month', 2629800], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
  const [u, size] = units.find(([, v]) => Math.abs(s) >= v) || ['second', 1];
  return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(Math.round(s / size), u);
}

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div class="output-hero">
        <div><span class="muted">Now (Unix seconds)</span><div class="big-mono" data-now></div></div>
        <button type="button" class="btn btn--secondary btn--sm" data-copynow>Copy</button>
      </div>
      <div class="split">
        <div class="stack">
          <label class="field">Unix timestamp (seconds or milliseconds)
            <input class="input mono" data-ts placeholder="1700000000" />
          </label>
          <div class="table-wrap" data-ts-out hidden><table class="table"><tbody data-ts-rows></tbody></table></div>
        </div>
        <div class="stack">
          <label class="field">Date and time (your time zone)
            <input class="input" type="datetime-local" step="1" data-dt />
          </label>
          <div class="table-wrap" data-dt-out hidden><table class="table"><tbody data-dt-rows></tbody></table></div>
        </div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const tick = () => { $(panel, '[data-now]').textContent = Math.floor(Date.now() / 1000); };
  tick();
  const timer = setInterval(tick, 1000);
  window.addEventListener('pagehide', () => clearInterval(timer));
  $(panel, '[data-copynow]').addEventListener('click', () => copyText($(panel, '[data-now]').textContent));

  const rows = (pairs) => pairs.map(([k, v]) => `<tr><th>${k}</th><td class="mono">${esc(v)}</td></tr>`).join('');

  $(panel, '[data-ts]').addEventListener('input', (e) => {
    const out = $(panel, '[data-ts-out]');
    if (!e.target.value.trim()) { out.hidden = true; setStatus(status, ''); return; }
    try {
      const { date, unit } = parseTimestamp(e.target.value);
      $(panel, '[data-ts-rows]').innerHTML = rows([
        ['Read as', unit],
        ['Local', date.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'long' })],
        ['UTC', date.toUTCString()],
        ['ISO 8601', date.toISOString()],
        ['Relative', relative(date)],
      ]);
      out.hidden = false;
      setStatus(status, '');
    } catch (err) {
      out.hidden = true;
      setStatus(status, err.message, true);
    }
  });

  $(panel, '[data-dt]').addEventListener('input', (e) => {
    const out = $(panel, '[data-dt-out]');
    const d = new Date(e.target.value);
    if (!e.target.value || Number.isNaN(d.getTime())) { out.hidden = true; return; }
    $(panel, '[data-dt-rows]').innerHTML = rows([
      ['Unix seconds', String(Math.floor(d.getTime() / 1000))],
      ['Unix milliseconds', String(d.getTime())],
      ['ISO 8601 (UTC)', d.toISOString()],
      ['Relative', relative(d)],
    ]);
    out.hidden = false;
  });

  return { acceptText: (t) => { const i = $(panel, '[data-ts]'); i.value = t.trim(); i.dispatchEvent(new Event('input')); } };
}
