import { pdfTool } from '../lib/pdfpage.js';
import { parseRanges } from './pdf-split.js';
import { $ } from '../lib/ui.js';

export function mount(root) {
  return pdfTool(root, {
    title: 'Drop a PDF to remove pages from',
    runLabel: 'Delete pages & download',
    suffix: 'trimmed',
    optionsHtml: `
      <label class="field">Pages to delete
        <input class="input" data-pages placeholder="e.g. 2, 5-7, 10-" />
      </label>`,
    run(doc, panel) {
      const total = doc.getPageCount();
      const drop = new Set();
      for (const [a, b] of parseRanges($(panel, '[data-pages]').value, total)) for (let n = a; n <= b; n++) drop.add(n);
      if (drop.size >= total) throw new Error('That would delete every page. Keep at least one.');
      // Remove from the end so earlier indexes stay valid.
      [...drop].sort((x, y) => y - x).forEach((n) => doc.removePage(n - 1));
      return `Deleted ${drop.size} page${drop.size === 1 ? '' : 's'}, ${total - drop.size} left`;
    },
  });
}
