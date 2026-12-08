import { diffLines } from '../lib/diff.js';
import { html, esc, setStatus, $ } from '../lib/ui.js';

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div class="split">
        <label class="field">Original<textarea class="textarea mono" data-a placeholder="Paste the first version"></textarea></label>
        <label class="field">Changed<textarea class="textarea mono" data-b placeholder="Paste the second version"></textarea></label>
      </div>
      <div class="row-between">
        <div class="check-row">
          <label class="check"><input type="checkbox" data-trim> Ignore spaces at line ends</label>
          <label class="check"><input type="checkbox" data-case> Ignore upper/lower case</label>
          <label class="check"><input type="checkbox" data-only> Show changes only</label>
        </div>
        <div class="row">
          <button type="button" class="btn btn--ghost btn--sm" data-swap>Swap</button>
          <button type="button" class="btn btn--primary" data-run>Compare</button>
        </div>
      </div>
      <div class="stats" data-stats></div>
      <div class="diff-view" data-out hidden></div>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const aIn = $(panel, '[data-a]');
  const bIn = $(panel, '[data-b]');
  const out = $(panel, '[data-out]');
  const status = $(panel, '[data-status]');

  function run() {
    const norm = (s) => {
      let t = s;
      if ($(panel, '[data-trim]').checked) t = t.replace(/\s+$/, '');
      if ($(panel, '[data-case]').checked) t = t.toLowerCase();
      return t;
    };
    const aLines = aIn.value.split(/\r?\n/);
    const bLines = bIn.value.split(/\r?\n/);
    let ops;
    try {
      // Diff on normalised keys, then show original text.
      const keyed = diffLines(aLines.map(norm), bLines.map(norm));
      let ai = 0, bi = 0;
      ops = keyed.map(({ op }) => (op === 'add' ? { op, line: bLines[bi++] } : op === 'del' ? { op, line: aLines[ai++] } : (bi++, { op, line: aLines[ai++] })));
    } catch (err) {
      setStatus(status, err.message, true);
      return;
    }
    setStatus(status, '');
    const added = ops.filter((o) => o.op === 'add').length;
    const removed = ops.filter((o) => o.op === 'del').length;
    $(panel, '[data-stats]').innerHTML = `
      <div class="stat"><span>Lines added</span><strong>${added}</strong></div>
      <div class="stat"><span>Lines removed</span><strong>${removed}</strong></div>
      <div class="stat"><span>Unchanged</span><strong>${ops.length - added - removed}</strong></div>`;
    const only = $(panel, '[data-only]').checked;
    const sign = { add: '+ ', del: '- ', eq: '  ' };
    const shown = only ? ops.filter((o) => o.op !== 'eq') : ops;
    out.hidden = false;
    out.innerHTML = added + removed === 0
      ? '<div class="diff-eq">The texts are identical.</div>'
      : shown.map((o) => `<div class="diff-${o.op}">${sign[o.op]}${esc(o.line) || ' '}</div>`).join('');
  }

  $(panel, '[data-run]').addEventListener('click', run);
  $(panel, '[data-swap]').addEventListener('click', () => { [aIn.value, bIn.value] = [bIn.value, aIn.value]; if (!out.hidden) run(); });
  panel.querySelectorAll('input[type=checkbox]').forEach((c) => c.addEventListener('change', () => { if (!out.hidden) run(); }));

  return { acceptText: (t) => { aIn.value = t; bIn.focus(); } };
}
