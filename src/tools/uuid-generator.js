import { html, copyText, download, $ } from '../lib/ui.js';

export function uuidv4() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div class="output-hero">
        <span class="big-mono" data-one></span>
        <div class="row">
          <button type="button" class="btn btn--secondary btn--sm" data-copy1>Copy</button>
          <button type="button" class="btn btn--primary btn--sm" data-new>New UUID</button>
        </div>
      </div>
      <div class="row">
        <label class="field" style="flex-direction:row;align-items:center;gap:8px">How many
          <input class="input" type="number" min="1" max="1000" value="10" data-n style="width:100px" />
        </label>
        <label class="check"><input type="checkbox" data-upper> UPPER CASE</label>
        <label class="check"><input type="checkbox" data-nodash> No dashes</label>
        <button type="button" class="btn btn--secondary" data-bulk>Generate list</button>
      </div>
      <div data-list-wrap hidden class="stack">
        <pre class="code-pre" data-list></pre>
        <div class="row">
          <button type="button" class="btn btn--secondary btn--sm" data-copyall>Copy all</button>
          <button type="button" class="btn btn--ghost btn--sm" data-dl>Download .txt</button>
        </div>
      </div>
    </div>`);
  root.appendChild(panel);
  const fmt = (u) => {
    let s = $(panel, '[data-nodash]').checked ? u.replace(/-/g, '') : u;
    return $(panel, '[data-upper]').checked ? s.toUpperCase() : s;
  };
  const one = () => { $(panel, '[data-one]').textContent = fmt(uuidv4()); };
  $(panel, '[data-new]').addEventListener('click', one);
  $(panel, '[data-copy1]').addEventListener('click', () => copyText($(panel, '[data-one]').textContent));
  $(panel, '[data-bulk]').addEventListener('click', () => {
    const n = Math.min(1000, Math.max(1, Math.floor(+$(panel, '[data-n]').value || 1)));
    $(panel, '[data-list]').textContent = Array.from({ length: n }, () => fmt(uuidv4())).join('\n');
    $(panel, '[data-list-wrap]').hidden = false;
  });
  panel.querySelectorAll('input[type=checkbox]').forEach((c) => c.addEventListener('change', one));
  $(panel, '[data-copyall]').addEventListener('click', () => copyText($(panel, '[data-list]').textContent));
  $(panel, '[data-dl]').addEventListener('click', () => download($(panel, '[data-list]').textContent, 'uuids.txt', 'text/plain'));
  one();
  return {};
}
