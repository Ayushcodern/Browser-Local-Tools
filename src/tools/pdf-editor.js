// DEB PDF Editor: edit existing text, add text, images, shapes, drawings and
// signatures, OCR scanned pages, then save. Everything runs in this browser.
//
// Model coordinates are PDF points in pdf.js "viewport space" at scale 1:
// origin top-left of the page as you SEE it (page rotation already applied).
// On save, viewport.convertToPdfPoint() maps them back to PDF user space.
import { html, esc, dropzone, download, setStatus, toast, baseName, loadImage, canvasToBlob, $ } from '../lib/ui.js';

const STD = {
  sans: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'],
  serif: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'],
  mono: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'],
};
const CSS_FONT = {
  sans: 'Helvetica, Arial, sans-serif',
  serif: '"Times New Roman", Times, serif',
  mono: '"Courier New", Courier, monospace',
  custom: 'DebUserFont, sans-serif',
};
const ASCENT = 0.93; // baseline offset inside a 1.2 line box, as a fraction of font size
const LINE = 1.2;

const TOOLS = [
  ['select', 'Select', '↖'],
  ['edit', 'Edit text', '✎'],
  ['text', 'Add text', 'T'],
  ['image', 'Image', '▣'],
  ['whiteout', 'Whiteout', '▭'],
  ['highlight', 'Highlight', '▬'],
  ['rect', 'Box', '□'],
  ['ellipse', 'Ellipse', '○'],
  ['line', 'Line', '╱'],
  ['draw', 'Draw', '✍'],
  ['sign', 'Signature', '✒'],
];
const HINTS = {
  select: 'Click any text on the page to edit it (Enter adds a new line). Click an added item to select it. Drag to move, drag the corner dot to resize, double-click text to edit it. Del removes it, Ctrl+Z undoes.',
  edit: 'Click any text to change it. Enter adds a new line, Esc or a click outside finishes. Scanned pages are read automatically.',
  text: 'Click where the new text should go, then type. Click outside to finish.',
  image: 'Click where the image should go. You can also drag an image file onto a page, or press Ctrl+V.',
  whiteout: 'Drag over anything to cover it with white.',
  highlight: 'Drag over text to highlight it.',
  rect: 'Drag on the page to draw a box.',
  ellipse: 'Drag on the page to draw an ellipse.',
  line: 'Drag on the page to draw a line.',
  draw: 'Draw freehand with the mouse or a pen.',
  sign: 'Click where your signature should go.',
};

const hex01 = (hex) => { const n = parseInt(hex.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
let uid = 0;
const newId = () => `o${Date.now().toString(36)}${(uid++).toString(36)}`;

export function mount(root) {
  const ui = html(`
    <div class="ed">
      <div class="panel" data-start><div data-drop></div></div>
      <div data-work hidden>
        <div class="ed-bar">
          <div class="ed-tools" role="toolbar" aria-label="Editing tools">
            ${TOOLS.map(([k, l, i]) => `<button type="button" class="ed-tool${k === 'select' ? ' is-active' : ''}" data-tool="${k}" title="${l}"><span aria-hidden="true">${i}</span> ${l}</button>`).join('')}
          </div>
          <div class="ed-props">
            <select class="select ed-sm" data-p="font" title="Font">
              <option value="sans">Sans</option><option value="serif">Serif</option><option value="mono">Mono</option><option value="custom" disabled>Your font</option>
            </select>
            <input class="input ed-sm" type="number" min="4" max="300" step="0.5" value="14" data-p="size" title="Text size" style="width:66px" />
            <button type="button" class="ed-tog" data-p="bold" title="Bold"><b>B</b></button>
            <button type="button" class="ed-tog" data-p="italic" title="Italic"><i>I</i></button>
            <label class="ed-col" title="Text / line colour"><input type="color" value="#111111" data-p="color" /></label>
            <span class="ed-sep"></span>
            <label class="ed-col" title="Fill colour"><input type="color" value="#ffffff" data-p="fill" /></label>
            <label class="check" title="No fill"><input type="checkbox" data-p="nofill" checked /> No fill</label>
            <input class="input ed-sm" type="number" min="0" max="40" step="0.5" value="2" data-p="strokeWidth" title="Line width" style="width:58px" />
            <input type="range" min="10" max="100" value="100" data-p="opacity" title="Opacity" style="width:76px" />
            <span class="ed-sep"></span>
            <button type="button" class="btn btn--ghost btn--sm" data-act="font" title="Load a .ttf or .otf font for ₹, Hindi and other characters">Load font…</button>
            <button type="button" class="btn btn--ghost btn--sm" data-act="ocr" title="Recognise text on the page you are looking at">OCR page</button>
            <label class="check" title="Also recognise Hindi"><input type="checkbox" data-hin /> हिंदी</label>
          </div>
          <div class="ed-right">
            <button type="button" class="btn btn--ghost btn--sm" data-act="undo" title="Undo (Ctrl+Z)">↶</button>
            <button type="button" class="btn btn--ghost btn--sm" data-act="redo" title="Redo (Ctrl+Y)">↷</button>
            <button type="button" class="btn btn--ghost btn--sm" data-act="zout" title="Zoom out">−</button>
            <span class="muted" data-zoom style="min-width:44px;text-align:center">100%</span>
            <button type="button" class="btn btn--ghost btn--sm" data-act="zin" title="Zoom in">+</button>
            <button type="button" class="btn btn--ghost btn--sm" data-act="delete" title="Delete selected (Del)">Delete</button>
            <button type="button" class="btn btn--ghost btn--sm" data-act="close">Close</button>
            <button type="button" class="btn btn--primary btn--sm" data-act="save">Save PDF</button>
          </div>
        </div>
        <p class="muted" data-hint style="margin:8px 2px 0"></p>
        <div class="status" data-status style="margin-top:8px"></div>
        <div class="ed-scroll ed-mode-select" data-scroll></div>
      </div>
      <input type="file" accept="image/*" data-imgpick hidden />
      <input type="file" accept=".ttf,.otf,font/ttf,font/otf" data-fontpick hidden />
    </div>`);
  root.appendChild(ui);

  const start = $(ui, '[data-start]');
  const work = $(ui, '[data-work]');
  const scroll = $(ui, '[data-scroll]');
  const status = $(ui, '[data-status]');
  const imgPick = $(ui, '[data-imgpick]');
  const fontPick = $(ui, '[data-fontpick]');

  // ---------- state ----------
  let lib = null;          // pdfjsLib
  let pdf = null;          // pdf.js document
  let srcBytes = null;     // original PDF bytes (never modified)
  let fileName = 'document.pdf';
  /** @type {{index:number, vp1:any, w:number, h:number, rotate:number, items:any[]|null, wrap:HTMLElement, canvas:HTMLCanvasElement, objs:HTMLElement, tl:HTMLElement, rendered:boolean, renderScale:number, task:any}[]} */
  let pages = [];
  let objects = [];
  const images = new Map(); // imgId -> { bytes, kind: 'png'|'jpg', url }
  let zoom = 1;
  let tool = 'select';
  let selectedId = null;
  let history = [];
  let future = [];
  let dirty = false;
  let customFont = null; // { bytes, name }
  let editing = null;    // { o, el }
  let pendingPoint = null;
  const props = { font: 'sans', size: 14, bold: false, italic: false, color: '#111111', fill: '#ffffff', nofill: true, strokeWidth: 2, opacity: 100 };

  $(ui, '[data-drop]').appendChild(dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF to edit', sub: 'Edit its text, add text, images, shapes and signatures', onFiles: (f) => openFile(f[0]) }));

  const find = (id) => objects.find((o) => o.id === id);
  const selected = () => (selectedId ? find(selectedId) : null);

  // ---------- history ----------
  function push() {
    history.push(JSON.stringify(objects));
    if (history.length > 150) history.shift();
    future = [];
    dirty = true;
  }
  function restore(json) {
    objects = JSON.parse(json);
    selectedId = null;
    pages.forEach((p) => { renderObjects(p); renderTextLayer(p); });
  }
  function undo() { if (editing) editing.el.blur(); if (!history.length) return; future.push(JSON.stringify(objects)); restore(history.pop()); }
  function redo() { if (!future.length) return; history.push(JSON.stringify(objects)); restore(future.pop()); }

  // ---------- open ----------
  async function openFile(file) {
    if (!file) return;
    if (!(file.type === 'application/pdf' || /\.pdf$/i.test(file.name))) { setStatus(status, 'That is not a PDF.', true); return; }
    start.hidden = true;
    work.hidden = false;
    setStatus(status, 'Opening PDF…');
    try {
      const mod = await import('../lib/pdfjs.js');
      lib = mod.pdfjsLib;
      srcBytes = new Uint8Array(await file.arrayBuffer());
      pdf = await mod.openPdf(srcBytes);
      fileName = file.name;
      pages = [];
      for (let i = 0; i < pdf.numPages; i++) {
        const page = await pdf.getPage(i + 1);
        const vp1 = page.getViewport({ scale: 1 });
        pages.push({ index: i, vp1, w: vp1.width, h: vp1.height, rotate: vp1.rotation, items: null, rendered: false, renderScale: 0 });
      }
      objects = []; history = []; future = []; dirty = false; selectedId = null; images.clear();
      const avail = Math.max(300, scroll.clientWidth - 64);
      const widest = Math.max(...pages.map((p) => p.w));
      zoom = Math.max(0.5, Math.min(2, Math.floor((avail / widest) * 4) / 4));
      buildPages();
      setTool('select');
      setStatus(status, `${pdf.numPages} page${pdf.numPages === 1 ? '' : 's'} · ${esc(file.name)}. Click any text to edit it.`);
      autoOcr(pdf);
    } catch (err) {
      console.error(err);
      const msg = err?.name === 'PasswordException' ? 'This PDF is password-protected. Unlock it first, then open it here.' : `Cannot open this PDF: ${err.message || err}`;
      setStatus(status, msg, true);
      start.hidden = false;
      work.hidden = true;
    }
  }

  function close() {
    if (dirty && !confirm('Close without saving your changes?')) return;
    observer.disconnect();
    pdf?.destroy?.();
    pdf = null; pages = []; objects = []; srcBytes = null; dirty = false;
    scroll.innerHTML = '';
    work.hidden = true;
    start.hidden = false;
    setStatus(status, '');
  }

  // ---------- pages ----------
  const observer = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) renderPage(pages[+en.target.dataset.page]);
  }, { root: scroll, rootMargin: '600px 0px' });

  function buildPages() {
    observer.disconnect();
    scroll.innerHTML = '';
    for (const p of pages) {
      p.wrap = html(`<div class="ed-page" data-page="${p.index}"><canvas></canvas><div class="ed-objs"></div><div class="ed-tl"></div><span class="ed-pno">${p.index + 1} / ${pages.length}</span></div>`);
      p.canvas = $(p.wrap, 'canvas');
      p.objs = $(p.wrap, '.ed-objs');
      p.tl = $(p.wrap, '.ed-tl');
      scroll.appendChild(p.wrap);
      bindPage(p);
    }
    layout();
  }

  function layout() {
    $(ui, '[data-zoom]').textContent = `${Math.round(zoom * 100)}%`;
    for (const p of pages) {
      p.wrap.style.width = `${p.w * zoom}px`;
      p.wrap.style.height = `${p.h * zoom}px`;
      p.rendered = false;
      observer.unobserve(p.wrap);
      observer.observe(p.wrap);
      renderObjects(p);
      renderTextLayer(p);
    }
  }

  async function renderPage(p) {
    if (!p || (p.rendered && p.renderScale === zoom * dpr())) return;
    const want = zoom;
    try {
      p.task?.cancel?.();
      const page = await pdf.getPage(p.index + 1);
      const { renderToCanvas } = await import('../lib/pdfjs.js');
      const { task } = renderToCanvas(page, want, p.canvas, dpr());
      p.task = task;
      await task.promise;
      if (want !== zoom) return;
      p.rendered = true;
      p.renderScale = want * dpr();
      if (!p.items) { const items = await loadItems(page, p); if (!p.items) p.items = items; renderTextLayer(p); }
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') console.error(err);
    }
  }
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);

  async function loadItems(page, p) {
    const tc = await page.getTextContent();
    const items = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const tx = lib.Util.transform(p.vp1.transform, it.transform);
      if (Math.abs(tx[1]) > 0.01 || Math.abs(tx[2]) > 0.01) continue; // only horizontal text
      const size = Math.abs(tx[3]) || Math.hypot(tx[2], tx[3]);
      if (!(size > 1)) continue;
      const fam = (tc.styles[it.fontName]?.fontFamily || '').toLowerCase();
      let name = '', bold = false, italic = false;
      try { const f = page.commonObjs.get(it.fontName); name = f?.name || ''; bold = !!f?.bold || /bold|black|heavy|semibold/i.test(name); italic = !!f?.italic || /italic|oblique/i.test(name); } catch { /* font not resolved */ }
      const family = /mono|courier/.test(fam + name.toLowerCase()) ? 'mono' : (/serif/.test(fam) && !/sans/.test(fam)) || /times|georgia|garamond|cambria/i.test(name) ? 'serif' : 'sans';
      items.push({ key: items.length, str: it.str, left: tx[4], baseline: tx[5], size, width: Math.abs(it.width) * p.vp1.scale, family, bold, italic });
    }
    return items;
  }

  function usedKeys(p) {
    const s = new Set();
    for (const o of objects) if (o.page === p.index && o.from != null) s.add(o.from);
    return s;
  }

  function renderTextLayer(p) {
    if (!p.tl) return;
    const used = usedKeys(p);
    p.hoverKey = '';
    p.tl.innerHTML = (p.items || []).filter((it) => !used.has(it.key)).map((it) =>
      `<span data-k="${it.key}" title="${esc(it.str)}" style="left:${it.left * zoom}px;top:${(it.baseline - it.size * 0.95) * zoom}px;width:${Math.max(4, it.width) * zoom}px;height:${it.size * 1.22 * zoom}px"></span>`).join('');
  }

  // ---------- objects ----------
  function bbox(o) {
    if (o.type === 'line' || o.type === 'ink') {
      const pts = o.type === 'line' ? [[o.p[0], o.p[1]], [o.p[2], o.p[3]]] : o.pts;
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      const pad = (o.sw || 1) / 2 + 2;
      const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
      return { x, y, w: Math.max(...xs) - x + pad, h: Math.max(...ys) - y + pad };
    }
    return { x: o.x, y: o.y, w: o.w || 0, h: o.h || 0 };
  }

  function objHtml(o) {
    const b = bbox(o);
    const z = zoom;
    const sel = o.id === selectedId ? ' is-sel' : '';
    const op = o.opacity ?? 1;
    const pos = `left:${b.x * z}px;top:${b.y * z}px;`;
    if (o.type === 'text') {
      const style = `font-family:${CSS_FONT[o.font] || CSS_FONT.sans};font-size:${o.size * z}px;color:${o.color};font-weight:${o.bold ? 700 : 400};font-style:${o.italic ? 'italic' : 'normal'};opacity:${op}`;
      return `<div class="ed-obj ed-obj--text${sel}" data-id="${o.id}" style="${pos}"><div class="ed-text" style="${style}">${esc(o.text)}</div></div>`;
    }
    const size = `width:${b.w * z}px;height:${b.h * z}px;`;
    if (o.type === 'image') {
      return `<div class="ed-obj${sel}" data-id="${o.id}" style="${pos}${size}"><img src="${images.get(o.imgId)?.url || ''}" alt="" style="opacity:${op}" draggable="false" /><span class="ed-h"></span></div>`;
    }
    if (o.type === 'rect' || o.type === 'ellipse') {
      const sw = o.sw > 0 ? `border:${o.sw * z}px solid ${o.stroke};` : '';
      const fill = o.fill ? `background:${o.fill};` : '';
      const rad = o.type === 'ellipse' ? 'border-radius:50%;' : '';
      return `<div class="ed-obj${sel}" data-id="${o.id}" style="${pos}${size}"><div style="position:absolute;inset:0;box-sizing:border-box;${sw}${fill}${rad}opacity:${op}"></div><span class="ed-h"></span></div>`;
    }
    // line / ink
    const pts = o.type === 'line' ? `${o.p[0]},${o.p[1]} ${o.p[2]},${o.p[3]}` : o.pts.map((q) => `${q[0]},${q[1]}`).join(' ');
    return `<div class="ed-obj${sel}" data-id="${o.id}" style="${pos}${size}"><svg width="${b.w * z}" height="${b.h * z}" viewBox="${b.x} ${b.y} ${b.w} ${b.h}"><polyline points="${pts}" fill="none" stroke="${o.stroke}" stroke-width="${o.sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/></svg></div>`;
  }

  function renderObjects(p) {
    if (!p.objs) return;
    const list = objects.filter((o) => o.page === p.index);
    const covers = list.filter((o) => o.type === 'text' && o.cover).map((o) => {
      const c = o.cover;
      return `<div class="ed-cover" style="left:${c.x * zoom}px;top:${c.y * zoom}px;width:${c.w * zoom}px;height:${c.h * zoom}px;background:${c.color}"></div>`;
    });
    p.objs.innerHTML = covers.join('') + list.map(objHtml).join('');
  }
  const renderPageOf = (o) => renderObjects(pages[o.page]);

  function select(id) {
    selectedId = id;
    scroll.querySelectorAll('.ed-obj.is-sel').forEach((el) => el.classList.remove('is-sel'));
    if (!id) return;
    scroll.querySelector(`.ed-obj[data-id="${id}"]`)?.classList.add('is-sel');
    const o = find(id);
    if (o) syncProps(o);
  }

  function syncProps(o) {
    const set = (k, v) => { const el = $(ui, `[data-p="${k}"]`); if (!el) return; if (el.type === 'checkbox') el.checked = v; else el.value = v; };
    if (o.type === 'text') {
      set('font', o.font); set('size', o.size); set('color', o.color);
      $(ui, '[data-p="bold"]').classList.toggle('is-on', !!o.bold);
      $(ui, '[data-p="italic"]').classList.toggle('is-on', !!o.italic);
    } else if (o.stroke) set('color', o.stroke);
    if (o.type === 'rect' || o.type === 'ellipse') { set('nofill', !o.fill); if (o.fill) set('fill', o.fill); }
    if (o.sw != null) set('strokeWidth', o.sw);
    set('opacity', Math.round((o.opacity ?? 1) * 100));
  }

  function applyProp(name) {
    if (editing) { editing.o.keep = true; editing.el.blur(); } // commit typed text before restyling it
    const o = selected();
    if (!o) return;
    push();
    const op = props.opacity / 100;
    if (o.type === 'text') {
      if (name === 'font') o.font = props.font;
      if (name === 'size') o.size = props.size;
      if (name === 'bold') o.bold = props.bold;
      if (name === 'italic') o.italic = props.italic;
      if (name === 'color') o.color = props.color;
    } else {
      if (name === 'color' && o.type !== 'image') o.stroke = props.color;
      if ((name === 'fill' || name === 'nofill') && (o.type === 'rect' || o.type === 'ellipse')) o.fill = props.nofill ? null : props.fill;
      if (name === 'strokeWidth' && o.type !== 'image') o.sw = props.strokeWidth;
    }
    if (name === 'opacity') o.opacity = op;
    renderPageOf(o);
    select(o.id);
    if (o.type === 'text') requestAnimationFrame(() => measure(o));
  }

  function measure(o) {
    const el = scroll.querySelector(`.ed-obj[data-id="${o.id}"]`);
    if (el) { o.w = el.offsetWidth / zoom; o.h = el.offsetHeight / zoom; }
  }

  // ---------- page events ----------
  function pointOf(e, p) {
    const r = p.objs.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  }
  function track(onMove, onUp) {
    const move = (ev) => onMove(ev);
    const up = (ev) => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); onUp(ev); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function bindPage(p) {
    p.objs.addEventListener('pointerdown', (e) => onDown(e, p));
    p.objs.addEventListener('dblclick', (e) => {
      const el = e.target.closest('.ed-obj');
      const o = el && find(el.dataset.id);
      if (o?.type === 'text') startEdit(o);
    });
    p.objs.addEventListener('pointermove', (e) => {
      if (e.buttons) return;
      const it = (tool === 'select' || tool === 'edit') && !e.target.closest('.ed-obj') ? itemAt(p, pointOf(e, p)) : null;
      const k = it ? String(it.key) : '';
      if (p.hoverKey === k) return;
      p.hoverKey = k;
      p.tl.querySelector('.is-hover')?.classList.remove('is-hover');
      if (k) p.tl.querySelector(`[data-k="${k}"]`)?.classList.add('is-hover');
      p.objs.style.cursor = k ? 'text' : '';
    });
    p.objs.addEventListener('pointerleave', () => { p.hoverKey = ''; p.tl.querySelector('.is-hover')?.classList.remove('is-hover'); p.objs.style.cursor = ''; });
    p.wrap.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
    p.wrap.addEventListener('drop', async (e) => {
      const files = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      const pt = pointOf(e, p);
      for (const f of files) await addImage(f, p, pt);
    });
  }

  function onDown(e, p) {
    if (e.button !== 0) return;
    if (editing && editing.el.contains(e.target)) return; // caret placement inside the text being edited
    const el = e.target.closest('.ed-obj');
    const o = el && find(el.dataset.id);
    const pt = pointOf(e, p);

    if (tool === 'edit' && o?.type === 'text') { e.preventDefault(); startEdit(o); return; }
    if (tool === 'select' || (tool === 'text' && o?.type === 'text')) {
      if (!o) {
        const it = tool === 'select' ? itemAt(p, pt) : null;
        if (it) { e.preventDefault(); editExisting(p, it); return; }
        select(null);
        return;
      }
      if (tool === 'text') { startEdit(o); return; }
      select(o.id);
      e.preventDefault();
      dragObject(o, p, pt, e.target.classList.contains('ed-h'));
      return;
    }
    e.preventDefault();
    // Clicking away from a text you are typing just finishes it; it doesn't start a new one.
    if (editing) { editing.el.blur(); if (tool === 'text') return; }
    // In Edit text mode an empty click switches back to Select, so other tools are easy to reach.
    if (tool === 'edit') {
      const it = itemAt(p, pt);
      if (it) { editExisting(p, it); return; }
      setTool('select');
      select(null);
      return;
    }
    switch (tool) {
      case 'text': {
        push();
        const t = { id: newId(), type: 'text', page: p.index, x: pt.x, y: pt.y - props.size * 0.6, text: '', font: props.font, size: props.size, bold: props.bold, italic: props.italic, color: props.color, opacity: props.opacity / 100 };
        objects.push(t);
        renderObjects(p);
        startEdit(t, true);
        break;
      }
      case 'whiteout': case 'highlight': case 'rect': case 'ellipse': drawBox(p, pt); break;
      case 'line': drawLine(p, pt); break;
      case 'draw': drawInk(p, pt); break;
      case 'image': pendingPoint = { p, pt }; imgPick.click(); break;
      case 'sign': openSignature(p, pt); break;
      default: break;
    }
  }

  function dragObject(o, p, pt0, resize) {
    const before = JSON.stringify(objects);
    const orig = JSON.parse(JSON.stringify(o));
    let moved = false;
    track((ev) => {
      const pt = pointOf(ev, p);
      const dx = pt.x - pt0.x, dy = pt.y - pt0.y;
      if (!moved && Math.hypot(dx, dy) * zoom < 3) return;
      moved = true;
      if (resize) {
        o.w = Math.max(4, orig.w + dx);
        o.h = o.type === 'image' && !ev.shiftKey ? o.w * (orig.h / orig.w) : Math.max(4, orig.h + dy);
      } else if (o.type === 'line') {
        o.p = [orig.p[0] + dx, orig.p[1] + dy, orig.p[2] + dx, orig.p[3] + dy];
      } else if (o.type === 'ink') {
        o.pts = orig.pts.map((q) => [q[0] + dx, q[1] + dy]);
      } else {
        o.x = orig.x + dx; o.y = orig.y + dy;
      }
      renderObjects(p);
    }, () => {
      if (moved) { history.push(before); future = []; dirty = true; }
    });
  }

  function drawBox(p, pt0) {
    push();
    const kind = tool;
    const o = {
      id: newId(), page: p.index, x: pt0.x, y: pt0.y, w: 1, h: 1,
      type: kind === 'ellipse' ? 'ellipse' : 'rect',
      ...(kind === 'whiteout' ? { fill: '#ffffff', stroke: '#ffffff', sw: 0, opacity: 1 }
        : kind === 'highlight' ? { fill: '#ffe94d', stroke: '#ffe94d', sw: 0, opacity: 0.4 }
          : { fill: props.nofill ? null : props.fill, stroke: props.color, sw: props.strokeWidth, opacity: props.opacity / 100 }),
    };
    objects.push(o);
    track((ev) => {
      const pt = pointOf(ev, p);
      o.x = Math.min(pt0.x, pt.x); o.y = Math.min(pt0.y, pt.y);
      o.w = Math.abs(pt.x - pt0.x); o.h = Math.abs(pt.y - pt0.y);
      renderObjects(p);
    }, () => {
      if (o.w * zoom < 4 && o.h * zoom < 4) {
        const def = kind === 'highlight' ? [120, 16] : kind === 'whiteout' ? [120, 24] : [120, 70];
        o.w = def[0]; o.h = def[1];
      }
      renderObjects(p);
      select(o.id);
    });
  }

  function drawLine(p, pt0) {
    push();
    const o = { id: newId(), type: 'line', page: p.index, p: [pt0.x, pt0.y, pt0.x, pt0.y], stroke: props.color, sw: Math.max(0.5, props.strokeWidth), opacity: props.opacity / 100 };
    objects.push(o);
    track((ev) => {
      const pt = pointOf(ev, p);
      let x = pt.x, y = pt.y;
      if (ev.shiftKey) { if (Math.abs(x - pt0.x) > Math.abs(y - pt0.y)) y = pt0.y; else x = pt0.x; }
      o.p = [pt0.x, pt0.y, x, y];
      renderObjects(p);
    }, () => {
      if (Math.hypot(o.p[2] - o.p[0], o.p[3] - o.p[1]) * zoom < 4) o.p = [pt0.x, pt0.y, pt0.x + 120, pt0.y];
      renderObjects(p);
      select(o.id);
    });
  }

  function drawInk(p, pt0) {
    push();
    const o = { id: newId(), type: 'ink', page: p.index, pts: [[pt0.x, pt0.y]], stroke: props.color, sw: Math.max(0.5, props.strokeWidth), opacity: props.opacity / 100 };
    objects.push(o);
    track((ev) => {
      const pt = pointOf(ev, p);
      const last = o.pts[o.pts.length - 1];
      if (Math.hypot(pt.x - last[0], pt.y - last[1]) * zoom >= 1.5) { o.pts.push([pt.x, pt.y]); renderObjects(p); }
    }, () => {
      if (o.pts.length === 1) o.pts.push([pt0.x + 0.5, pt0.y + 0.5]);
      renderObjects(p);
    });
  }

  // ---------- text editing ----------
  function startEdit(o, fresh = false) {
    if (editing && editing.o === o) return;
    if (editing) editing.el.blur();
    if (!fresh) push();
    select(o.id);
    const el = scroll.querySelector(`.ed-obj[data-id="${o.id}"] .ed-text`);
    if (!el) return;
    el.contentEditable = 'plaintext-only';
    if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    editing = { o, el };
    el.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') { el.blur(); return; }
      if (ev.key === 'Enter' && !ev.isComposing) {
        ev.preventDefault();
        if (!document.execCommand('insertText', false, '\n')) {
          const r = window.getSelection().getRangeAt(0);
          r.deleteContents();
          const nl = document.createTextNode('\n');
          r.insertNode(nl);
          r.setStartAfter(nl);
          r.collapse(true);
        }
      }
    });
    el.addEventListener('blur', (ev) => {
      // Changing font, size or colour in the toolbar keeps the edit even if the text is unchanged.
      if (ev.relatedTarget && ui.querySelector('.ed-bar')?.contains(ev.relatedTarget)) o.keep = true;
      finishEdit(o, el);
    }, { once: true });
  }

  function finishEdit(o, el) {
    if (!editing || editing.o !== o) return;
    editing = null;
    el.contentEditable = 'false';
    o.text = el.innerText.replace(/\r/g, '').replace(/\u200b/g, '').replace(/\n$/, '');
    const g = o.orig;
    const unchanged = g && !o.keep && o.text === g.text && o.size === g.size && o.font === g.font && !!o.bold === !!g.bold && !!o.italic === !!g.italic && o.color === g.color;
    if (unchanged || (!o.text.trim() && !o.cover)) {
      objects = objects.filter((x) => x !== o);
      selectedId = null;
      if (unchanged) history.pop(); // clicking a line without changing it leaves the page as it was
    } else {
      const box = el.parentElement;
      o.w = box.offsetWidth / zoom;
      o.h = box.offsetHeight / zoom;
    }
    renderPageOf(o);
    renderTextLayer(pages[o.page]);
    if (selectedId) select(selectedId);
  }

  /** Sample the page's rendered pixels to find the background and ink colour around a text line. */
  function sampleColors(p, it) {
    const s = p.renderScale;
    const out = { bg: '#ffffff', ink: '#111111' };
    if (!p.rendered || !s) return out;
    const ctx = p.canvas.getContext('2d', { willReadFrequently: true });
    const x0 = Math.max(0, Math.floor((it.left - 2) * s));
    const y0 = Math.max(0, Math.floor((it.baseline - it.size * 0.95) * s));
    const w = Math.min(p.canvas.width - x0, Math.ceil((it.width + 4) * s));
    const h = Math.min(p.canvas.height - y0, Math.ceil(it.size * 1.2 * s));
    if (w <= 0 || h <= 0) return out;
    const d = ctx.getImageData(x0, y0, w, h).data;
    const buckets = new Map();
    for (let i = 0; i < d.length; i += 8) {
      const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
      const b = buckets.get(k) || [0, 0, 0, 0];
      b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3]++;
      buckets.set(k, b);
    }
    let best = null;
    for (const b of buckets.values()) if (!best || b[3] > best[3]) best = b;
    const bg = [best[0] / best[3], best[1] / best[3], best[2] / best[3]];
    let far = 0, ink = [17, 17, 17];
    for (let i = 0; i < d.length; i += 4) {
      const dist = Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
      if (dist > far) { far = dist; ink = [d[i], d[i + 1], d[i + 2]]; }
    }
    return { bg: toHex(...bg), ink: far > 60 ? toHex(...ink) : '#111111' };
  }

  function editExisting(p, it) {
    if (!it) return;
    if (editing) editing.el.blur();
    push();
    const { bg, ink } = sampleColors(p, it);
    const family = customFont && it.ocr ? 'custom' : it.family;
    const size = fitSize(it, family);
    const o = {
      id: newId(), type: 'text', page: p.index, from: it.key,
      x: it.left, y: it.baseline - size * ASCENT,
      text: it.str, size, font: family, bold: it.bold, italic: it.italic, color: ink, opacity: 1,
      orig: { text: it.str, size, font: family, bold: it.bold, italic: it.italic, color: ink },
      cover: { x: it.left - 1, y: it.baseline - it.size * 0.95, w: it.width + 2, h: it.size * 1.22, color: bg },
    };
    objects.push(o);
    renderObjects(p);
    renderTextLayer(p);
    startEdit(o, true);
  }

  // ---------- images & signatures ----------
  async function addImage(file, p, pt, widthPt) {
    try {
      const img = await loadImage(file);
      let bytes = new Uint8Array(await file.arrayBuffer());
      let kind = file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : null;
      if (!kind) {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        bytes = new Uint8Array(await (await canvasToBlob(c, 'image/png')).arrayBuffer());
        kind = 'png';
      }
      const imgId = newId();
      images.set(imgId, { bytes, kind, url: img.src });
      const w = widthPt || Math.min(img.naturalWidth * 0.75, p.w * 0.5);
      const h = w * (img.naturalHeight / img.naturalWidth);
      const at = pt || { x: p.w / 2, y: p.h / 3 };
      push();
      const o = { id: newId(), type: 'image', page: p.index, imgId, x: Math.max(0, at.x - w / 2), y: Math.max(0, at.y - h / 2), w, h, opacity: 1 };
      objects.push(o);
      renderObjects(p);
      setTool('select');
      select(o.id);
    } catch (err) {
      setStatus(status, `Cannot add that image: ${err.message}`, true);
    }
  }

  imgPick.addEventListener('change', async () => {
    const f = imgPick.files[0];
    imgPick.value = '';
    if (!f) return;
    const at = pendingPoint || { p: currentPage(), pt: null };
    pendingPoint = null;
    await addImage(f, at.p, at.pt);
  });

  function openSignature(p, pt) {
    const modal = html(`
      <div class="cmd-modal" style="place-items:center">
        <div class="cmd-box" style="max-width:660px;padding:18px" role="dialog" aria-label="Draw signature">
          <div class="row-between" style="margin-bottom:10px"><h3 style="margin:0">Draw your signature</h3>
            <label class="ed-col" title="Ink colour"><input type="color" value="#1d3a8a" data-ink /></label></div>
          <canvas class="ed-sigpad" width="1200" height="400"></canvas>
          <div class="row-between" style="margin-top:12px">
            <button type="button" class="btn btn--ghost btn--sm" data-clear>Clear</button>
            <div class="row">
              <button type="button" class="btn btn--ghost btn--sm" data-cancel>Cancel</button>
              <button type="button" class="btn btn--primary btn--sm" data-use>Place signature</button>
            </div>
          </div>
        </div>
      </div>`);
    document.body.appendChild(modal);
    const c = $(modal, 'canvas');
    const g = c.getContext('2d');
    g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 6;
    let drawing = false, any = false;
    const at = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)]; };
    c.addEventListener('pointerdown', (e) => { drawing = true; any = true; c.setPointerCapture(e.pointerId); g.strokeStyle = $(modal, '[data-ink]').value; g.beginPath(); g.moveTo(...at(e)); });
    c.addEventListener('pointermove', (e) => { if (!drawing) return; g.lineTo(...at(e)); g.stroke(); });
    c.addEventListener('pointerup', () => { drawing = false; });
    const done = () => modal.remove();
    $(modal, '[data-clear]').addEventListener('click', () => { g.clearRect(0, 0, c.width, c.height); any = false; });
    $(modal, '[data-cancel]').addEventListener('click', done);
    modal.addEventListener('click', (e) => { if (e.target === modal) done(); });
    $(modal, '[data-use]').addEventListener('click', async () => {
      if (!any) { toast('Draw your signature first', 'err'); return; }
      // Crop to the drawn area.
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) {
        if (d[(y * c.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      const pad = 8;
      x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width, x1 + pad); y1 = Math.min(c.height, y1 + pad);
      const out = document.createElement('canvas');
      out.width = x1 - x0; out.height = y1 - y0;
      out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
      const blob = await canvasToBlob(out, 'image/png');
      done();
      await addImage(new File([blob], 'signature.png', { type: 'image/png' }), p, pt, 150);
    });
  }

  // ---------- custom font ----------
  fontPick.addEventListener('change', async () => {
    const f = fontPick.files[0];
    fontPick.value = '';
    if (!f) return;
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const face = new FontFace('DebUserFont', bytes);
      await face.load();
      document.fonts.add(face);
      customFont = { bytes, name: f.name };
      const opt = $(ui, '[data-p="font"] option[value="custom"]');
      opt.disabled = false;
      opt.textContent = `Your font (${baseName(f.name)})`;
      props.font = 'custom';
      $(ui, '[data-p="font"]').value = 'custom';
      applyProp('font');
      toast(`Loaded ${f.name}`);
    } catch (err) {
      setStatus(status, `That font could not be loaded: ${err.message}`, true);
    }
  });

  // ---------- OCR ----------
  let ocrQueue = Promise.resolve();
  const langsNow = () => ($(ui, '[data-hin]').checked ? ['eng', 'hin'] : ['eng']);
  const hinNote = () => (langsNow().includes('hin') && !customFont ? ' For Hindi, click "Load font…" and pick a font with Hindi letters before saving.' : '');

  async function ensureItems(p) {
    if (!p.items) { const items = await loadItems(await pdf.getPage(p.index + 1), p); if (!p.items) p.items = items; }
    return p.items;
  }

  /** Recognise one page and add its lines as editable text. Running it again replaces the earlier OCR lines. */
  async function ocrOne(p, label) {
    await ensureItems(p);
    const page = await pdf.getPage(p.index + 1);
    const { renderToCanvas } = await import('../lib/pdfjs.js');
    const scale = Math.min(3, 2600 / Math.max(p.w, p.h));
    const c = document.createElement('canvas');
    await renderToCanvas(page, scale, c).task.promise;
    const { recognize, progressText } = await import('../lib/ocr.js');
    const r = await recognize(c, langsNow(), (m) => setStatus(status, `${label}: ${progressText(m)}`));
    const used = usedKeys(p);
    p.items = p.items.filter((it) => !it.ocr || used.has(it.key));
    let next = p.items.reduce((m, it) => Math.max(m, it.key + 1), 0);
    let added = 0;
    for (const l of r.lines) {
      const text = l.text.trim();
      if (!text || (l.confidence ?? 100) < 25) continue; // skip noise
      const b = l.bbox;
      const h = (b.y1 - b.y0) / scale;
      p.items.push({ key: next++, str: text, left: b.x0 / scale, baseline: b.y1 / scale - h * 0.2, size: Math.max(4, h * 0.95), width: (b.x1 - b.x0) / scale, family: 'sans', bold: false, italic: false, ocr: true });
      added++;
    }
    p.ocrDone = true;
    renderTextLayer(p);
    return added;
  }

  /** "OCR page" button: (re)read the page in view, e.g. after ticking Hindi. */
  function ocrPage() {
    const p = currentPage();
    if (!p) return;
    const btn = $(ui, '[data-act="ocr"]');
    btn.disabled = true;
    ocrQueue = ocrQueue.then(async () => {
      try {
        const n = await ocrOne(p, `Reading page ${p.index + 1}`);
        setStatus(status, n ? `Page ${p.index + 1}: found ${n} lines. Click any text to edit it.${hinNote()}` : 'No text found on this page.', !n);
      } catch (err) {
        console.error(err);
        setStatus(status, `OCR failed: ${err.message || err}`, true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  /** After opening: find pages with no real text (scans) and OCR them in the background. */
  function autoOcr(doc) {
    ocrQueue = ocrQueue.then(async () => {
      const scanned = [];
      for (const p of pages) {
        if (pdf !== doc) return;
        await ensureItems(p);
        if (!p.ocrDone && !p.items.some((it) => !it.ocr)) scanned.push(p);
      }
      if (!scanned.length) return;
      let total = 0;
      for (const [i, p] of scanned.entries()) {
        if (pdf !== doc) return;
        try {
          total += await ocrOne(p, `Reading scanned page ${i + 1} of ${scanned.length}`);
        } catch (err) {
          console.error(err);
          setStatus(status, `OCR failed on page ${p.index + 1}: ${err.message || err}`, true);
          return;
        }
      }
      if (pdf === doc) setStatus(status, `Text recognised on ${scanned.length} scanned page${scanned.length === 1 ? '' : 's'} (${total} lines). Click any text to edit it.${hinNote()}`);
    }).catch((err) => console.error(err));
  }

  /** The not-yet-edited text line under a point, if any. */
  function itemAt(p, pt) {
    if (!p.items) return null;
    const used = usedKeys(p);
    let best = null;
    let area = Infinity;
    for (const it of p.items) {
      if (used.has(it.key)) continue;
      const x0 = it.left - 2, x1 = it.left + Math.max(4, it.width) + 2;
      const y0 = it.baseline - it.size * 0.95, y1 = it.baseline + it.size * 0.3;
      if (pt.x >= x0 && pt.x <= x1 && pt.y >= y0 && pt.y <= y1) {
        const a = (x1 - x0) * (y1 - y0);
        if (a < area) { area = a; best = it; }
      }
    }
    return best;
  }

  /** Font size that makes the new text as wide as the original line (keeps edits looking seamless). */
  const measureCtx = document.createElement('canvas').getContext('2d');
  function fitSize(it, family) {
    measureCtx.font = `${it.italic ? 'italic ' : ''}${it.bold ? 700 : 400} 100px ${CSS_FONT[family] || CSS_FONT.sans}`;
    const w100 = measureCtx.measureText(it.str).width;
    let size = it.size;
    if (w100 > 0 && it.width > 0) {
      const [lo, hi] = it.ocr ? [0.6, 1.6] : [0.85, 1.15];
      size = Math.min(it.size * hi, Math.max(it.size * lo, (it.width / w100) * 100));
    }
    return Math.round(size * 10) / 10;
  }

  function currentPage() {
    if (!pages.length) return null;
    const r = scroll.getBoundingClientRect();
    const mid = r.top + r.height / 3;
    return pages.find((p) => { const b = p.wrap.getBoundingClientRect(); return b.top <= mid && b.bottom >= mid; })
      || pages.reduce((best, p) => (Math.abs(p.wrap.getBoundingClientRect().top - mid) < Math.abs(best.wrap.getBoundingClientRect().top - mid) ? p : best), pages[0]);
  }

  // ---------- save ----------
  async function save() {
    if (editing) editing.el.blur();
    const btn = $(ui, '[data-act="save"]');
    btn.disabled = true;
    setStatus(status, 'Saving…');
    try {
      const { PDFDocument, StandardFonts, rgb, degrees, LineCapStyle } = await import('pdf-lib');
      const doc = await PDFDocument.load(srcBytes, { updateMetadata: false });
      const out = doc.getPages();
      const fonts = {};
      const embeddedImgs = new Map();
      const col = (hex) => rgb(...hex01(hex));

      async function fontFor(o) {
        if (o.font === 'custom') {
          if (!customFont) throw new Error('Load your font again ("Load font…") before saving.');
          if (!fonts.custom) {
            const { default: fontkit } = await import('@pdf-lib/fontkit');
            doc.registerFontkit(fontkit);
            fonts.custom = await doc.embedFont(customFont.bytes, { subset: true });
          }
          return fonts.custom;
        }
        const name = (STD[o.font] || STD.sans)[(o.bold ? 1 : 0) + (o.italic ? 2 : 0)];
        if (!fonts[name]) fonts[name] = await doc.embedFont(StandardFonts[name]);
        return fonts[name];
      }
      async function imageFor(id) {
        if (embeddedImgs.has(id)) return embeddedImgs.get(id);
        const im = images.get(id);
        const e = im.kind === 'jpg' ? await doc.embedJpg(im.bytes) : await doc.embedPng(im.bytes);
        embeddedImgs.set(id, e);
        return e;
      }

      for (const o of objects) {
        const p = pages[o.page];
        const pg = out[o.page];
        const P = (x, y) => p.vp1.convertToPdfPoint(x, y);
        const rotate = degrees(p.rotate);
        const opacity = o.opacity ?? 1;
        if (o.type === 'text') {
          if (o.cover) {
            const c = o.cover;
            const [x, y] = P(c.x, c.y + c.h);
            pg.drawRectangle({ x, y, width: c.w, height: c.h, color: col(c.color), borderWidth: 0, rotate });
          }
          const font = await fontFor(o);
          const lines = o.text.split('\n');
          for (const [i, line] of lines.entries()) {
            if (!line) continue;
            try { font.widthOfTextAtSize(line, o.size); } catch {
              throw new Error(`"${line.slice(0, 40)}" has characters the built-in fonts can't show (like ₹ or Hindi). Click "Load font…", pick a .ttf font that has them, select the text and choose "Your font".`);
            }
            const [x, y] = P(o.x, o.y + o.size * (ASCENT + LINE * i));
            pg.drawText(line, { x, y, size: o.size, font, color: col(o.color), opacity, rotate });
          }
        } else if (o.type === 'image') {
          const [x, y] = P(o.x, o.y + o.h);
          pg.drawImage(await imageFor(o.imgId), { x, y, width: o.w, height: o.h, opacity, rotate });
        } else if (o.type === 'rect') {
          const [x, y] = P(o.x, o.y + o.h);
          pg.drawRectangle({
            x, y, width: o.w, height: o.h, rotate,
            color: o.fill ? col(o.fill) : undefined, opacity,
            borderColor: o.sw > 0 ? col(o.stroke) : undefined, borderWidth: o.sw > 0 ? o.sw : 0, borderOpacity: opacity,
          });
        } else if (o.type === 'ellipse') {
          const [x, y] = P(o.x + o.w / 2, o.y + o.h / 2);
          const sideways = p.rotate % 180 !== 0;
          pg.drawEllipse({
            x, y, xScale: (sideways ? o.h : o.w) / 2, yScale: (sideways ? o.w : o.h) / 2,
            color: o.fill ? col(o.fill) : undefined, opacity,
            borderColor: o.sw > 0 ? col(o.stroke) : undefined, borderWidth: o.sw > 0 ? o.sw : 0, borderOpacity: opacity,
          });
        } else if (o.type === 'line') {
          const [x1, y1] = P(o.p[0], o.p[1]);
          const [x2, y2] = P(o.p[2], o.p[3]);
          pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: o.sw, color: col(o.stroke), opacity, lineCap: LineCapStyle.Round });
        } else if (o.type === 'ink') {
          for (let i = 1; i < o.pts.length; i++) {
            const [x1, y1] = P(o.pts[i - 1][0], o.pts[i - 1][1]);
            const [x2, y2] = P(o.pts[i][0], o.pts[i][1]);
            pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: o.sw, color: col(o.stroke), opacity, lineCap: LineCapStyle.Round });
          }
        }
      }
      const bytes = await doc.save({ useObjectStreams: true });
      download(bytes, `${baseName(fileName)}-edited.pdf`, 'application/pdf');
      dirty = false;
      const covered = objects.filter((o) => o.cover).length;
      setStatus(status, `Saved.${covered ? ` ${covered} edited line${covered === 1 ? ' is' : 's are'} covered and replaced; the original text is still inside the file underneath (it can be found by copy or search).` : ''}`);
    } catch (err) {
      console.error(err);
      setStatus(status, err.message || String(err), true);
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- toolbar ----------
  function setTool(t) {
    if (editing) editing.el.blur();
    tool = t;
    ui.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('is-active', b.dataset.tool === t));
    scroll.className = `ed-scroll ed-mode-${t}${t === 'edit' ? ' ed-editmode' : ''}${['rect', 'ellipse', 'whiteout', 'highlight', 'line', 'draw', 'text', 'sign', 'image'].includes(t) ? ' ed-draw' : ''}`;
    $(ui, '[data-hint]').textContent = HINTS[t] || '';
    if (t !== 'select') select(null);
    if (t === 'edit' && pages.length && pages.every((p) => p.items && p.items.length === 0)) setStatus(status, 'This PDF has no editable text, it may be a scan. Click "OCR page" to recognise the text on a page.');
  }

  ui.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.tool === 'image' && pages.length) { pendingPoint = null; imgPick.click(); return; }
    setTool(b.dataset.tool);
  }));

  ui.querySelectorAll('[data-p]').forEach((el) => {
    const name = el.dataset.p;
    if (el.classList.contains('ed-tog')) {
      el.addEventListener('mousedown', (e) => e.preventDefault()); // keep text focus
      el.addEventListener('click', () => {
        props[name] = !props[name];
        const o = selected();
        if (o?.type === 'text') props[name] = !o[name];
        el.classList.toggle('is-on', props[name]);
        applyProp(name);
      });
      return;
    }
    el.addEventListener('change', () => {
      props[name] = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? +el.value : el.value;
      applyProp(name);
    });
    if (el.type === 'range') el.addEventListener('input', () => { props[name] = +el.value; });
  });

  const act = {
    undo, redo, save, close,
    zin: () => { zoom = Math.min(4, zoom + 0.25); layout(); },
    zout: () => { zoom = Math.max(0.25, zoom - 0.25); layout(); },
    delete: () => deleteSelected(),
    font: () => fontPick.click(),
    ocr: () => ocrPage(),
  };
  ui.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act[b.dataset.act]?.()));

  function deleteSelected() {
    const o = selected();
    if (!o) return;
    push();
    objects = objects.filter((x) => x !== o);
    selectedId = null;
    renderPageOf(o);
    renderTextLayer(pages[o.page]);
  }

  document.addEventListener('keydown', (e) => {
    if (work.hidden || !pages.length) return;
    const t = e.target;
    if (t.isContentEditable || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) { e.preventDefault(); deleteSelected(); }
    else if (e.key === 'Escape') { select(null); setTool('select'); }
    else if (e.key.startsWith('Arrow') && selectedId) {
      e.preventDefault();
      const o = selected();
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      push();
      if (o.type === 'line') o.p = [o.p[0] + dx, o.p[1] + dy, o.p[2] + dx, o.p[3] + dy];
      else if (o.type === 'ink') o.pts = o.pts.map((q) => [q[0] + dx, q[1] + dy]);
      else { o.x += dx; o.y += dy; }
      renderPageOf(o);
      select(o.id);
    }
  });

  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  setStatus(status, '');
  return {
    acceptFiles: (files) => {
      const pdfFile = files.find((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
      if (pdfFile && (!pages.length || !dirty || confirm('Open a different PDF? Unsaved changes will be lost.'))) { openFile(pdfFile); return; }
      const imgs = files.filter((f) => f.type.startsWith('image/'));
      if (imgs.length && pages.length) imgs.forEach((f) => addImage(f, currentPage(), null));
    },
  };
}
