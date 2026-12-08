import { html, $ } from '../lib/ui.js';

const fmt = (n) => (Number.isFinite(n) ? String(+n.toFixed(6)) : '-');

export const CALCS = [
  { id: 'of', a: 'What is', b: '% of', calc: (a, b) => (a / 100) * b, out: (r) => fmt(r) },
  { id: 'is', a: '', b: 'is what % of', calc: (a, b) => (a / b) * 100, out: (r) => `${fmt(r)}%` },
  { id: 'change', a: 'From', b: 'to', calc: (a, b) => ((b - a) / Math.abs(a)) * 100, out: (r) => (Number.isFinite(r) ? `${r > 0 ? '+' : ''}${fmt(r)}% ${r > 0 ? 'increase' : r < 0 ? 'decrease' : ''}` : '-') },
  { id: 'add', a: 'Add', b: '% to', calc: (a, b) => b * (1 + a / 100), out: (r) => fmt(r) },
  { id: 'sub', a: 'Take', b: '% off', calc: (a, b) => b * (1 - a / 100), out: (r) => fmt(r) },
];

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      ${CALCS.map((c) => `
        <div class="row-between file-row" data-calc="${c.id}" style="padding:12px 14px">
          <div class="row">
            ${c.a ? `<span>${c.a}</span>` : ''}
            <input class="input" type="number" step="any" data-a style="width:130px" aria-label="First value" />
            <span>${c.b}</span>
            <input class="input" type="number" step="any" data-b style="width:130px" aria-label="Second value" />
          </div>
          <strong class="big-mono" style="font-size:1.05rem" data-r>-</strong>
        </div>`).join('')}
    </div>`);
  root.appendChild(panel);
  for (const c of CALCS) {
    const row = $(panel, `[data-calc="${c.id}"]`);
    const update = () => {
      const a = parseFloat($(row, '[data-a]').value), b = parseFloat($(row, '[data-b]').value);
      $(row, '[data-r]').textContent = Number.isFinite(a) && Number.isFinite(b) ? c.out(c.calc(a, b)) : '-';
    };
    row.addEventListener('input', update);
  }
  return {};
}
