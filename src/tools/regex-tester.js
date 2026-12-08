import { html, esc, setStatus, $ } from '../lib/ui.js';

const MAX_MATCHES = 1000;

/** Returns [{index, text, groups: string[], named}] for every match (capped). */
export function findMatches(pattern, flags, text) {
  const f = flags.includes('g') ? flags : flags + 'g';
  const re = new RegExp(pattern, f);
  const out = [];
  let m;
  while ((m = re.exec(text)) && out.length < MAX_MATCHES) {
    out.push({ index: m.index, text: m[0], groups: m.slice(1), named: m.groups || null });
    if (m[0] === '') re.lastIndex++; // avoid an endless loop on empty matches
  }
  return out;
}

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div class="row" style="flex-wrap:nowrap">
        <span class="mono muted">/</span>
        <input class="input mono" data-pat placeholder="\\b\\w+@\\w+\\.\\w+\\b" aria-label="Pattern" />
        <span class="mono muted">/</span>
        <input class="input mono" data-flags value="gi" style="width:90px" aria-label="Flags" />
      </div>
      <p class="muted" style="margin:0">Flags: g all matches · i ignore case · m multi-line · s dot matches newline · u unicode</p>
      <textarea class="textarea mono" rows="8" data-text placeholder="Text to test against"></textarea>
      <div class="status" data-status></div>
      <div class="code-pre" data-hl hidden style="max-height:260px"></div>
      <div class="table-wrap" data-tbl hidden><table class="table"><thead><tr><th>#</th><th>Match</th><th>Position</th><th>Groups</th></tr></thead><tbody data-rows></tbody></table></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const pat = $(panel, '[data-pat]');
  const flags = $(panel, '[data-flags]');
  const text = $(panel, '[data-text]');

  function run() {
    const hl = $(panel, '[data-hl]');
    const tbl = $(panel, '[data-tbl]');
    if (!pat.value) { hl.hidden = tbl.hidden = true; setStatus(status, ''); return; }
    let matches;
    try {
      if (/[^gimsuyd]/.test(flags.value)) throw new Error('Unknown flag. Use only g, i, m, s, u, y, d');
      matches = findMatches(pat.value, flags.value, text.value);
    } catch (err) {
      hl.hidden = tbl.hidden = true;
      setStatus(status, `Invalid pattern: ${err.message}`, true);
      return;
    }
    setStatus(status, `${matches.length}${matches.length >= MAX_MATCHES ? '+' : ''} match${matches.length === 1 ? '' : 'es'}`);
    let pos = 0;
    let out = '';
    for (const m of matches) {
      if (m.index < pos) continue;
      out += esc(text.value.slice(pos, m.index)) + `<mark class="mark" style="padding:0 2px;border-radius:3px">${esc(m.text) || '&#8203;'}</mark>`;
      pos = m.index + m.text.length;
    }
    out += esc(text.value.slice(pos));
    hl.innerHTML = out;
    hl.hidden = !text.value;
    $(panel, '[data-rows]').innerHTML = matches.slice(0, 200).map((m, i) => {
      const g = m.named ? Object.entries(m.named).map(([k, v]) => `${k}: ${v ?? ''}`) : m.groups.map((v, j) => `$${j + 1}: ${v ?? ''}`);
      return `<tr><td>${i + 1}</td><td class="mono">${esc(m.text)}</td><td>${m.index}</td><td class="mono">${esc(g.join(' · '))}</td></tr>`;
    }).join('');
    tbl.hidden = matches.length === 0;
  }
  [pat, flags, text].forEach((el) => el.addEventListener('input', run));
  return { acceptText: (t) => { text.value = t; run(); } };
}
