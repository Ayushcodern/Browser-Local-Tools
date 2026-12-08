import { html, esc, copyText, $ } from '../lib/ui.js';

/** Split into words, also breaking camelCase, snake_case and kebab-case. */
export function words(s) {
  return s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'via', 'vs']);

export const CASES = {
  upper: { label: 'UPPER CASE', fn: (s) => s.toUpperCase() },
  lower: { label: 'lower case', fn: (s) => s.toLowerCase() },
  title: {
    label: 'Title Case',
    fn: (s) => s.toLowerCase().replace(/[\p{L}\p{N}']+/gu, (w, i) => (i > 0 && SMALL.has(w) ? w : cap(w))),
  },
  sentence: {
    label: 'Sentence case',
    fn: (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (m, p, c) => p + c.toUpperCase()),
  },
  camel: { label: 'camelCase', fn: (s) => words(s).map((w, i) => (i ? cap(w) : w.toLowerCase())).join('') },
  pascal: { label: 'PascalCase', fn: (s) => words(s).map(cap).join('') },
  snake: { label: 'snake_case', fn: (s) => words(s).map((w) => w.toLowerCase()).join('_') },
  kebab: { label: 'kebab-case', fn: (s) => words(s).map((w) => w.toLowerCase()).join('-') },
  constant: { label: 'CONSTANT_CASE', fn: (s) => words(s).map((w) => w.toUpperCase()).join('_') },
  alternate: { label: 'aLtErNaTe', fn: (s) => [...s].map((c, i) => (i % 2 ? c.toUpperCase() : c.toLowerCase())).join('') },
};

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <textarea class="textarea" rows="7" data-in placeholder="Type or paste text"></textarea>
      <div class="row">
        ${Object.entries(CASES).map(([k, c]) => `<button type="button" class="btn btn--secondary btn--sm" data-case="${k}">${esc(c.label)}</button>`).join('')}
      </div>
      <div class="row">
        <button type="button" class="btn btn--primary btn--sm" data-copy>Copy result</button>
      </div>
    </div>`);
  root.appendChild(panel);
  const input = $(panel, '[data-in]');
  panel.querySelectorAll('[data-case]').forEach((b) =>
    b.addEventListener('click', () => { input.value = CASES[b.dataset.case].fn(input.value); }),
  );
  $(panel, '[data-copy]').addEventListener('click', () => copyText(input.value));
  return { acceptText: (t) => { input.value = t; } };
}
