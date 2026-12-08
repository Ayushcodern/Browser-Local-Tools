import { compressPdf, LEVELS } from '../lib/pdf-compress.js';
import { html, esc, dropzone, formatBytes, setStatus, baseName, downloadMany, $ } from '../lib/ui.js';

export function mount(root) {
  /** @type {File[]} */
  let files = [];
  let outputs = [];

  const panel = html(`
    <div class="panel stack">
      <div data-drop></div>
      <div data-opts hidden class="stack">
        <div class="file-row"><span class="name" data-name></span><button type="button" class="btn btn--ghost btn--sm" data-reset>Change files</button></div>
        <div class="grid-3">
          ${Object.entries(LEVELS).map(([k, l]) => `
            <label class="file-row" style="cursor:pointer;flex-direction:column;align-items:flex-start;gap:2px;padding:12px 14px">
              <span class="check"><input type="radio" name="level" value="${k}" ${k === 'recommended' ? 'checked' : ''}> <strong>${l.label}</strong></span>
              <span class="muted">${l.note} · images up to ${l.maxDim}px, JPEG ${Math.round(l.quality * 100)}%</span>
            </label>`).join('')}
        </div>
        <label class="check"><input type="checkbox" data-meta checked> Remove document info (title, author, software)</label>
        <div class="row"><button type="button" class="btn btn--primary" data-run>Compress</button></div>
      </div>
      <div class="stats" data-stats></div>
      <div class="table-wrap" data-tbl hidden><table class="table"><thead><tr><th>File</th><th>Before</th><th>After</th><th>Saved</th><th>Images shrunk</th></tr></thead><tbody data-rows></tbody></table></div>
      <div class="status" data-status></div>
      <div class="row" data-dl-row hidden><button type="button" class="btn btn--primary" data-dl>Download</button></div>
      <p class="muted" style="margin:0">Photos and scans inside the PDF are resized and saved as JPEG. Text and drawings are not changed, so they stay sharp and selectable. PDFs that are mostly text are usually small already and shrink less.</p>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const stats = $(panel, '[data-stats]');
  const rows = $(panel, '[data-rows]');
  const dropHost = $(panel, '[data-drop]');
  const opts = $(panel, '[data-opts]');
  const runBtn = $(panel, '[data-run]');
  const dlRow = $(panel, '[data-dl-row]');

  dropHost.appendChild(dropzone({ accept: 'application/pdf,.pdf', multiple: true, title: 'Drop PDFs to compress', sub: 'One or several at once', onFiles: load }));

  function clearResults() {
    outputs = [];
    stats.innerHTML = '';
    rows.innerHTML = '';
    $(panel, '[data-tbl]').hidden = true;
    dlRow.hidden = true;
  }

  function load(list) {
    const pdfs = list.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (!pdfs.length) { setStatus(status, 'Those are not PDFs.', true); return; }
    files = pdfs;
    clearResults();
    const total = pdfs.reduce((n, f) => n + f.size, 0);
    $(panel, '[data-name]').innerHTML = pdfs.length === 1
      ? `${esc(pdfs[0].name)} <span class="muted">· ${formatBytes(total)}</span>`
      : `${pdfs.length} PDFs <span class="muted">· ${formatBytes(total)} total</span>`;
    runBtn.textContent = pdfs.length === 1 ? 'Compress PDF' : `Compress all ${pdfs.length}`;
    dropHost.hidden = true;
    opts.hidden = false;
    setStatus(status, '');
  }

  runBtn.addEventListener('click', async () => {
    const level = panel.querySelector('input[name=level]:checked').value;
    runBtn.disabled = true;
    clearResults();
    const t0 = performance.now();
    let before = 0, after = 0, failed = 0;
    const skippedAll = {};
    for (const [i, f] of files.entries()) {
      const label = files.length > 1 ? `${i + 1} of ${files.length} (${f.name})` : f.name;
      setStatus(status, `Reading ${label}…`);
      try {
        const { bytes, stats: s } = await compressPdf(await f.arrayBuffer(), {
          level,
          stripMetadata: $(panel, '[data-meta]').checked,
          onProgress: (d, n) => setStatus(status, n ? `${label}: images ${d} of ${n}` : `${label}: compressing…`),
        });
        for (const [k, v] of Object.entries(s.skipped)) if (k !== 'already small' && k !== 'no gain') skippedAll[k] = (skippedAll[k] || 0) + v;
        const smaller = bytes.length < f.size;
        // Never return a bigger file: keep the original if we could not improve it.
        outputs.push({ name: smaller ? `${baseName(f.name)}-compressed.pdf` : f.name, data: smaller ? new Blob([bytes], { type: 'application/pdf' }) : f });
        before += f.size;
        after += smaller ? bytes.length : f.size;
        rows.insertAdjacentHTML('beforeend', `<tr><td>${esc(f.name)}</td><td>${formatBytes(f.size)}</td><td>${smaller ? formatBytes(bytes.length) : 'kept original'}</td><td>${smaller ? `${((1 - bytes.length / f.size) * 100).toFixed(0)}%` : '-'}</td><td>${s.recompressed} of ${s.images}</td></tr>`);
      } catch (err) {
        failed++;
        rows.insertAdjacentHTML('beforeend', `<tr><td>${esc(f.name)}</td><td colspan="4">Failed (encrypted or damaged?): ${esc(err.message)}</td></tr>`);
      }
      $(panel, '[data-tbl]').hidden = false;
    }
    const saved = before - after;
    stats.innerHTML = before ? `
      <div class="stat"><span>Before</span><strong>${formatBytes(before)}</strong></div>
      <div class="stat"><span>After</span><strong>${formatBytes(after)}</strong></div>
      <div class="stat"><span>Saved</span><strong>${saved > 0 ? `${formatBytes(saved)} (${((saved / before) * 100).toFixed(0)}%)` : 'none'}</strong></div>` : '';
    const skipped = Object.entries(skippedAll);
    const note = skipped.length ? ` Some images were left as they were: ${skipped.map(([k, v]) => `${v} × ${k}`).join(', ')}.` : '';
    if (outputs.length && saved > 0) {
      dlRow.hidden = false;
      $(panel, '[data-dl]').textContent = outputs.length === 1 ? 'Download compressed PDF' : `Download all ${outputs.length} as ZIP`;
      setStatus(status, `Done in ${((performance.now() - t0) / 1000).toFixed(1)} s.${failed ? ` ${failed} failed.` : ''}${note}`);
    } else if (outputs.length) {
      setStatus(status, `These PDFs could not be made smaller at the ${LEVELS[level].label} level.${note}${level !== 'strong' ? ' Try Strong.' : ''}`);
    } else {
      setStatus(status, 'No PDF could be compressed.', true);
    }
    runBtn.disabled = false;
  });

  $(panel, '[data-dl]').addEventListener('click', () => outputs.length && downloadMany(outputs, 'compressed-pdfs.zip'));
  $(panel, '[data-reset]').addEventListener('click', () => { files = []; clearResults(); dropHost.hidden = false; opts.hidden = true; setStatus(status, ''); });

  return { acceptFiles: load };
}
