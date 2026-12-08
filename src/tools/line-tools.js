import { html, copyText, download, setStatus, $ } from '../lib/ui.js';
import { randInt } from './password-generator.js';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export const OPS = {
  sortAz: { label: 'Sort A → Z', fn: (l) => [...l].sort(collator.compare) },
  sortZa: { label: 'Sort Z → A', fn: (l) => [...l].sort((a, b) => collator.compare(b, a)) },
  sortLen: { label: 'Sort by length', fn: (l) => [...l].sort((a, b) => a.length - b.length) },
  dedupe: { label: 'Remove duplicates', fn: (l) => [...new Set(l)] },
  dedupeCi: { label: 'Remove duplicates (any case)', fn: (l) => { const seen = new Set(); return l.filter((x) => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); } },
  trim: { label: 'Trim spaces', fn: (l) => l.map((x) => x.trim()) },
  noEmpty: { label: 'Remove empty lines', fn: (l) => l.filter((x) => x.trim() !== '') },
  reverse: { label: 'Reverse order', fn: (l) => [...l].reverse() },
  shuffle: { label: 'Shuffle', fn: (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; } },
  number: { label: 'Number lines', fn: (l) => l.map((x, i) => `${i + 1}. ${x}`) },
  unnumber: { label: 'Remove numbering', fn: (l) => l.map((x) => x.replace(/^\s*\d+[.)]\s*/, '')) },
};

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <textarea class="textarea mono" rows="12" data-in placeholder="One item per line"></textarea>
      <div class="row">
        ${Object.entries(OPS).map(([k, o]) => `<button type="button" class="btn btn--secondary btn--sm" data-op="${k}">${o.label}</button>`).join('')}
      </div>
      <div class="row-between">
        <span class="muted" data-count></span>
        <div class="row">
          <button type="button" class="btn btn--ghost btn--sm" data-undo disabled>Undo</button>
          <button type="button" class="btn btn--ghost btn--sm" data-dl>Download .txt</button>
          <button type="button" class="btn btn--primary btn--sm" data-copy>Copy</button>
        </div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const input = $(panel, '[data-in]');
  const undoBtn = $(panel, '[data-undo]');
  const history = [];
  const count = () => {
    const lines = input.value ? input.value.split(/\r?\n/) : [];
    $(panel, '[data-count]').textContent = `${lines.length} lines · ${new Set(lines).size} unique`;
  };

  panel.querySelectorAll('[data-op]').forEach((b) =>
    b.addEventListener('click', () => {
      const before = input.value;
      const out = OPS[b.dataset.op].fn(before.split(/\r?\n/)).join('\n');
      history.push(before);
      undoBtn.disabled = false;
      input.value = out;
      const diff = before.split(/\r?\n/).length - out.split('\n').length;
      setStatus($(panel, '[data-status]'), diff > 0 ? `Removed ${diff} line${diff === 1 ? '' : 's'}` : '');
      count();
    }),
  );
  undoBtn.addEventListener('click', () => { input.value = history.pop() ?? input.value; undoBtn.disabled = !history.length; count(); });
  input.addEventListener('input', count);
  $(panel, '[data-copy]').addEventListener('click', () => copyText(input.value));
  $(panel, '[data-dl]').addEventListener('click', () => download(input.value, 'lines.txt', 'text/plain'));
  count();
  return { acceptText: (t) => { input.value = t; count(); } };
}
