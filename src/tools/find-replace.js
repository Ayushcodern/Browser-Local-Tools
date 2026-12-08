import { html, copyText, setStatus, $ } from '../lib/ui.js';

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Returns { text, count }. Throws on an invalid regular expression. */
export function replaceAll(text, find, replacement, { regex = false, caseSensitive = false, wholeWord = false } = {}) {
  if (!find) return { text, count: 0 };
  let src = regex ? find : escRe(find);
  if (wholeWord) src = `\\b(?:${src})\\b`;
  const re = new RegExp(src, `g${caseSensitive ? '' : 'i'}u`);
  let count = 0;
  const out = text.replace(re, (...args) => {
    count++;
    if (!regex) return replacement;
    // Support $1, $&, $<name> in regex mode
    const m = args[0];
    const groups = typeof args[args.length - 1] === 'object' ? args[args.length - 1] : undefined;
    const caps = args.slice(1, groups ? -3 : -2);
    return replacement.replace(/\$(\d+|&|<([^>]+)>)/g, (_, k, name) =>
      k === '&' ? m : name ? groups?.[name] ?? '' : caps[+k - 1] ?? '');
  });
  return { text: out, count };
}

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <textarea class="textarea" rows="10" data-in placeholder="Paste text here"></textarea>
      <div class="grid-2">
        <label class="field">Find<input class="input" data-find /></label>
        <label class="field">Replace with<input class="input" data-rep /></label>
      </div>
      <div class="row-between">
        <div class="check-row">
          <label class="check"><input type="checkbox" data-case> Match case</label>
          <label class="check"><input type="checkbox" data-word> Whole words</label>
          <label class="check"><input type="checkbox" data-regex> Regular expression ($1 for groups)</label>
        </div>
        <div class="row">
          <button type="button" class="btn btn--ghost btn--sm" data-undo disabled>Undo</button>
          <button type="button" class="btn btn--secondary btn--sm" data-copy>Copy</button>
          <button type="button" class="btn btn--primary" data-run>Replace all</button>
        </div>
      </div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const input = $(panel, '[data-in]');
  const status = $(panel, '[data-status]');
  const undo = $(panel, '[data-undo]');
  let prev = null;
  const opts = () => ({ regex: $(panel, '[data-regex]').checked, caseSensitive: $(panel, '[data-case]').checked, wholeWord: $(panel, '[data-word]').checked });

  function preview() {
    try {
      const { count } = replaceAll(input.value, $(panel, '[data-find]').value, '', opts());
      setStatus(status, $(panel, '[data-find]').value ? `${count} match${count === 1 ? '' : 'es'}` : '');
    } catch (err) {
      setStatus(status, `Invalid pattern: ${err.message}`, true);
    }
  }
  panel.querySelectorAll('[data-find], input[type=checkbox]').forEach((el) => el.addEventListener('input', preview));
  input.addEventListener('input', preview);

  $(panel, '[data-run]').addEventListener('click', () => {
    try {
      const r = replaceAll(input.value, $(panel, '[data-find]').value, $(panel, '[data-rep]').value, opts());
      prev = input.value;
      undo.disabled = false;
      input.value = r.text;
      setStatus(status, `Replaced ${r.count} match${r.count === 1 ? '' : 'es'}`);
    } catch (err) {
      setStatus(status, `Invalid pattern: ${err.message}`, true);
    }
  });
  undo.addEventListener('click', () => { if (prev !== null) { input.value = prev; prev = null; undo.disabled = true; preview(); } });
  $(panel, '[data-copy]').addEventListener('click', () => copyText(input.value));
  return { acceptText: (t) => { input.value = t; } };
}
