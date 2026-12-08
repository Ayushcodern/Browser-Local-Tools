import { html, $ } from '../lib/ui.js';

/** Parse "YYYY-MM-DD" as a local calendar date (no time-zone shift). */
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DAY = 86400000;

/** Whole days between two calendar dates (DST-safe). */
export const daysBetween = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY);

/** Add whole months, clamping to the last day (Jan 31 + 1 month = Feb 28/29). */
function addMonths(d, n) {
  const y = d.getFullYear(), m = d.getMonth() + n;
  const last = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(d.getDate(), last));
}

/** Years, months and days from a to b (a <= b). */
export function ymd(a, b) {
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (addMonths(a, months) > b) months--;
  const d = daysBetween(addMonths(a, months), b);
  return { y: Math.floor(months / 12), m: months % 12, d };
}

export function workdays(a, b) {
  let n = 0;
  const step = a <= b ? 1 : -1;
  for (let d = new Date(a); step > 0 ? d < b : d > b; d.setDate(d.getDate() + step)) {
    const wd = d.getDay();
    if (wd !== 0 && wd !== 6) n++;
  }
  return n;
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function mount(root) {
  const today = iso(new Date());
  const panel = html(`
    <div class="panel stack">
      <h3 style="margin:0">Days between two dates</h3>
      <div class="grid-3">
        <label class="field">From<input class="input" type="date" data-f value="${today}" /></label>
        <label class="field">To<input class="input" type="date" data-t value="${today}" /></label>
        <div></div>
      </div>
      <div class="stats" data-between></div>

      <h3 style="margin:14px 0 0">Add or subtract days</h3>
      <div class="grid-3">
        <label class="field">Start<input class="input" type="date" data-s value="${today}" /></label>
        <label class="field">Days (negative to go back)<input class="input" type="number" value="30" data-n /></label>
        <div class="field" style="justify-content:flex-end"><strong class="big-mono" style="font-size:1.05rem" data-added></strong></div>
      </div>

      <h3 style="margin:14px 0 0">Age</h3>
      <div class="grid-3">
        <label class="field">Date of birth<input class="input" type="date" data-dob /></label>
        <div class="field" style="justify-content:flex-end;grid-column:span 2"><strong data-age class="muted"></strong></div>
      </div>
    </div>`);
  root.appendChild(panel);

  function between() {
    const f = $(panel, '[data-f]').value, t = $(panel, '[data-t]').value;
    if (!f || !t) return;
    let a = parse(f), b = parse(t);
    const days = daysBetween(a, b);
    if (a > b) [a, b] = [b, a];
    const { y, m, d } = ymd(a, b);
    $(panel, '[data-between]').innerHTML = `
      <div class="stat"><span>Days</span><strong>${days.toLocaleString()}</strong></div>
      <div class="stat"><span>Weeks</span><strong>${(Math.abs(days) / 7).toFixed(1)}</strong></div>
      <div class="stat"><span>Years, months, days</span><strong>${y}y ${m}m ${d}d</strong></div>
      <div class="stat"><span>Working days (Mon-Fri)</span><strong>${workdays(a, b).toLocaleString()}</strong></div>`;
  }
  function added() {
    const s = $(panel, '[data-s]').value;
    const n = Math.trunc(+$(panel, '[data-n]').value || 0);
    if (!s) return;
    const d = parse(s);
    d.setDate(d.getDate() + n);
    $(panel, '[data-added]').textContent = d.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'long', day: 'numeric' });
  }
  function age() {
    const v = $(panel, '[data-dob]').value;
    const out = $(panel, '[data-age]');
    if (!v) { out.textContent = 'Pick a date of birth'; return; }
    const dob = parse(v);
    const now = parse(today);
    if (dob > now) { out.textContent = 'That date is in the future'; return; }
    const { y, m, d } = ymd(dob, now);
    const next = new Date(now.getFullYear(), dob.getMonth(), dob.getDate());
    if (next < now) next.setFullYear(next.getFullYear() + 1);
    const until = daysBetween(now, next);
    out.textContent = `${plural(y, 'year')}, ${plural(m, 'month')}, ${plural(d, 'day')} · ${until === 0 ? 'Birthday today!' : `next birthday in ${plural(until, 'day')}`}`;
  }
  panel.addEventListener('input', () => { between(); added(); age(); });
  between(); added(); age();
  return {};
}
