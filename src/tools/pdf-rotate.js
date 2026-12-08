import { degrees } from 'pdf-lib';
import { pdfTool } from '../lib/pdfpage.js';
import { parseRanges } from './pdf-split.js';
import { $ } from '../lib/ui.js';

export function mount(root) {
  return pdfTool(root, {
    title: 'Drop a PDF to rotate',
    runLabel: 'Rotate & download',
    suffix: 'rotated',
    optionsHtml: `
      <div class="grid-2">
        <label class="field">Turn by
          <select class="select" data-angle>
            <option value="90">90° clockwise</option>
            <option value="270">90° counter-clockwise</option>
            <option value="180">180°</option>
          </select>
        </label>
        <label class="field">Pages (leave empty for all)
          <input class="input" data-pages placeholder="e.g. 1, 3-5" />
        </label>
      </div>`,
    run(doc, panel) {
      const total = doc.getPageCount();
      const text = $(panel, '[data-pages]').value.trim();
      const ranges = text ? parseRanges(text, total) : [[1, total]];
      const angle = +$(panel, '[data-angle]').value;
      const pages = doc.getPages();
      const done = new Set();
      for (const [a, b] of ranges) {
        for (let n = a; n <= b; n++) {
          if (done.has(n)) continue;
          done.add(n);
          const p = pages[n - 1];
          p.setRotation(degrees((((p.getRotation().angle + angle) % 360) + 360) % 360));
        }
      }
      return `Rotated ${done.size} of ${total} pages`;
    },
  });
}
