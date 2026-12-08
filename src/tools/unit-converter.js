import { html, $ } from '../lib/ui.js';

// Factors convert one unit into the base unit of its group.
export const GROUPS = {
  Length: { base: 'm', units: { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 } },
  Weight: { base: 'kg', units: { mg: 1e-6, g: 0.001, kg: 1, tonne: 1000, oz: 0.028349523125, lb: 0.45359237, st: 6.35029318 } },
  Temperature: { base: 'C', units: { '°C': 'C', '°F': 'F', K: 'K' } },
  Area: { base: 'm²', units: { 'cm²': 1e-4, 'm²': 1, 'km²': 1e6, 'ft²': 0.09290304, acre: 4046.8564224, hectare: 1e4, 'sq yd': 0.83612736 } },
  Volume: { base: 'L', units: { mL: 0.001, L: 1, 'm³': 1000, tsp: 0.00492892159375, tbsp: 0.01478676478125, cup: 0.2365882365, 'US gal': 3.785411784, 'UK gal': 4.54609 } },
  Speed: { base: 'm/s', units: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, knot: 0.514444444 } },
  Data: { base: 'B', units: { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4 } },
  Time: { base: 's', units: { ms: 0.001, s: 1, min: 60, h: 3600, day: 86400, week: 604800, year: 31557600 } },
};

const toC = { C: (v) => v, F: (v) => (v - 32) * (5 / 9), K: (v) => v - 273.15 };
const fromC = { C: (v) => v, F: (v) => v * (9 / 5) + 32, K: (v) => v + 273.15 };

export function convert(group, value, from, to) {
  const g = GROUPS[group];
  if (group === 'Temperature') return fromC[g.units[to]](toC[g.units[from]](value));
  return (value * g.units[from]) / g.units[to];
}

const fmt = (n) => {
  if (!Number.isFinite(n)) return '';
  if (n !== 0 && (Math.abs(n) >= 1e12 || Math.abs(n) < 1e-6)) return n.toExponential(6).replace(/\.?0+e/, 'e');
  return String(+n.toPrecision(12));
};

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div class="tabs" role="group" aria-label="Unit type" data-groups>
        ${Object.keys(GROUPS).map((g, i) => `<button type="button" class="tab${i === 0 ? ' is-active' : ''}" data-g="${g}">${g}</button>`).join('')}
      </div>
      <div class="grid-2">
        <div class="stack">
          <input class="input" type="number" step="any" value="1" data-a aria-label="From value" />
          <select class="select" data-ua aria-label="From unit"></select>
        </div>
        <div class="stack">
          <input class="input" type="number" step="any" data-b aria-label="To value" />
          <select class="select" data-ub aria-label="To unit"></select>
        </div>
      </div>
      <div class="table-wrap"><table class="table"><tbody data-all></tbody></table></div>
    </div>`);
  root.appendChild(panel);
  const a = $(panel, '[data-a]'), b = $(panel, '[data-b]');
  const ua = $(panel, '[data-ua]'), ub = $(panel, '[data-ub]');
  let group = 'Length';

  function setGroup(g) {
    group = g;
    panel.querySelectorAll('[data-g]').forEach((t) => t.classList.toggle('is-active', t.dataset.g === g));
    const names = Object.keys(GROUPS[g].units);
    const opts = names.map((u) => `<option value="${u}">${u}</option>`).join('');
    ua.innerHTML = opts; ub.innerHTML = opts;
    ua.value = names[g === 'Temperature' ? 0 : Math.min(2, names.length - 1)];
    ub.value = names[g === 'Temperature' ? 1 : Math.min(names.length - 1, 5)];
    forward();
  }
  function table(value, unit) {
    $(panel, '[data-all]').innerHTML = Number.isFinite(value)
      ? Object.keys(GROUPS[group].units).map((u) => `<tr><th>${u}</th><td class="mono">${fmt(convert(group, value, unit, u))}</td></tr>`).join('')
      : '';
  }
  function forward() { const v = parseFloat(a.value); b.value = Number.isFinite(v) ? fmt(convert(group, v, ua.value, ub.value)) : ''; table(v, ua.value); }
  function backward() { const v = parseFloat(b.value); a.value = Number.isFinite(v) ? fmt(convert(group, v, ub.value, ua.value)) : ''; table(v, ub.value); }

  $(panel, '[data-groups]').addEventListener('click', (e) => { const t = e.target.closest('[data-g]'); if (t) setGroup(t.dataset.g); });
  a.addEventListener('input', forward);
  b.addEventListener('input', backward);
  ua.addEventListener('change', forward);
  ub.addEventListener('change', forward);
  setGroup('Length');
  return {};
}
