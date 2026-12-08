import { StandardFonts, rgb, degrees } from 'pdf-lib';
import { pdfTool } from '../lib/pdfpage.js';
import { $ } from '../lib/ui.js';

/**
 * Map a point in the page as you SEE it (after /Rotate) back to PDF user space.
 * Returns the user-space point and the text angle that makes text read upright.
 * @param {number} rot page rotation (0/90/180/270, clockwise)
 * @param {{x:number,y:number,width:number,height:number}} box crop box in user space
 * @param {number} vx @param {number} vy point in the visible frame (origin bottom-left)
 */
export function toUserSpace(rot, box, vx, vy) {
  const W = box.width, H = box.height;
  const r = ((rot % 360) + 360) % 360;
  let x, y;
  if (r === 90) { x = W - vy; y = vx; }
  else if (r === 180) { x = W - vx; y = H - vy; }
  else if (r === 270) { x = vy; y = H - vx; }
  else { x = vx; y = vy; }
  return { x: x + box.x, y: y + box.y, angle: r };
}

/** Size of the page as you see it. */
export const visibleSize = (rot, box) => (((rot % 360) + 360) % 180 === 90 ? { w: box.height, h: box.width } : { w: box.width, h: box.height });

export function mount(root) {
  return pdfTool(root, {
    title: 'Drop a PDF to number',
    runLabel: 'Add numbers & download',
    suffix: 'numbered',
    optionsHtml: `
      <div class="grid-3">
        <label class="field">Position
          <select class="select" data-pos>
            <option value="bc">Bottom center</option><option value="br">Bottom right</option><option value="bl">Bottom left</option>
            <option value="tc">Top center</option><option value="tr">Top right</option><option value="tl">Top left</option>
          </select>
        </label>
        <label class="field">Format
          <select class="select" data-fmt>
            <option value="{n}">1</option>
            <option value="Page {n}">Page 1</option>
            <option value="Page {n} of {total}">Page 1 of 10</option>
            <option value="{n} / {total}">1 / 10</option>
          </select>
        </label>
        <label class="field">Text size<input class="input" type="number" min="6" max="48" value="11" data-size /></label>
      </div>
      <div class="grid-2">
        <label class="field">Start numbering at page<input class="input" type="number" min="1" value="1" data-from /></label>
        <label class="field">First number shown<input class="input" type="number" min="0" value="1" data-start /></label>
      </div>`,
    async run(doc, panel) {
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const pos = $(panel, '[data-pos]').value;
      const fmt = $(panel, '[data-fmt]').value;
      const size = Math.min(48, Math.max(6, +$(panel, '[data-size]').value || 11));
      const from = Math.max(1, Math.floor(+$(panel, '[data-from]').value || 1));
      const start = Math.floor(+$(panel, '[data-start]').value || 0);
      const pages = doc.getPages();
      if (from > pages.length) throw new Error(`The PDF only has ${pages.length} pages`);
      const total = start + pages.length - from;
      const margin = 28;
      pages.slice(from - 1).forEach((page, i) => {
        const text = fmt.replace('{n}', String(start + i)).replace('{total}', String(total));
        const box = page.getCropBox();
        const rot = page.getRotation().angle;
        const { w: VW, h: VH } = visibleSize(rot, box);
        const tw = font.widthOfTextAtSize(text, size);
        const vx = pos[1] === 'l' ? margin : pos[1] === 'r' ? VW - margin - tw : (VW - tw) / 2;
        const vy = pos[0] === 'b' ? margin - size / 2 : VH - margin - size / 2;
        const p = toUserSpace(rot, box, vx, vy);
        page.drawText(text, { x: p.x, y: p.y, size, font, color: rgb(0.15, 0.15, 0.15), rotate: degrees(p.angle) });
      });
      return `Numbered ${pages.length - from + 1} pages`;
    },
  });
}
