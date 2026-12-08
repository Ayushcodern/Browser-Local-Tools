import { html, esc, copyText, setStatus, $ } from '../lib/ui.js';

export function hexToRgb(hex) {
  let h = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
export const rgbToHex = ({ r, g, b }) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

export function rgbToHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}
export function hslToRgb({ h, s, l }) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return { r: Math.round(f(0) * 255), g: Math.round(f(8) * 255), b: Math.round(f(4) * 255) };
}

/** Parse #hex, rgb(...) or hsl(...). */
export function parseColor(text) {
  const s = text.trim().toLowerCase();
  const hex = hexToRgb(s);
  if (hex) return hex;
  let m = s.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/);
  if (m && [m[1], m[2], m[3]].every((v) => +v <= 255)) return { r: +m[1], g: +m[2], b: +m[3] };
  m = s.match(/^hsla?\(\s*(\d{1,3}(?:\.\d+)?)(?:deg)?[\s,]+(\d{1,3}(?:\.\d+)?)%[\s,]+(\d{1,3}(?:\.\d+)?)%/);
  if (m && +m[2] <= 100 && +m[3] <= 100) return hslToRgb({ h: +m[1] % 360, s: +m[2], l: +m[3] });
  return null;
}

/** WCAG contrast ratio between two colors. */
export function contrast(a, b) {
  const lum = ({ r, g, b: bl }) => {
    const c = [r, g, bl].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div class="row" style="flex-wrap:nowrap;align-items:stretch">
        <input type="color" value="#2563eb" data-pick aria-label="Pick a colour" style="width:64px;min-height:44px;border:1.5px solid var(--border);border-radius:8px;background:none;padding:2px;cursor:pointer" />
        <input class="input mono" data-in value="#2563eb" placeholder="#2563eb, rgb(37 99 235) or hsl(221 83% 53%)" aria-label="Colour value" />
      </div>
      <div class="status" data-status></div>
      <div class="grid-2">
        <div data-swatch style="min-height:140px;border-radius:12px;border:1.5px solid var(--border-strong);display:grid;place-items:center;font-weight:800;font-size:1.3rem">Aa</div>
        <div class="table-wrap"><table class="table"><tbody data-rows></tbody></table></div>
      </div>
      <div class="stats" data-contrast></div>
    </div>`);
  root.appendChild(panel);
  const input = $(panel, '[data-in]');
  const pick = $(panel, '[data-pick]');
  const status = $(panel, '[data-status]');

  function show(rgb) {
    const hex = rgbToHex(rgb);
    const { h, s, l } = rgbToHsl(rgb);
    const vals = [['HEX', hex], ['RGB', `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`], ['HSL', `hsl(${h}, ${s}%, ${l}%)`], ['CSS var', `--color: ${hex};`]];
    $(panel, '[data-rows]').innerHTML = vals.map(([k, v]) => `<tr><th>${k}</th><td class="mono">${esc(v)}</td><td style="text-align:right"><button type="button" class="btn btn--ghost btn--sm" data-copy="${esc(v)}">Copy</button></td></tr>`).join('');
    const sw = $(panel, '[data-swatch]');
    sw.style.background = hex;
    const white = contrast(rgb, { r: 255, g: 255, b: 255 }), black = contrast(rgb, { r: 0, g: 0, b: 0 });
    sw.style.color = white >= black ? '#fff' : '#111318';
    const grade = (r) => (r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'AA large text' : 'Fails');
    $(panel, '[data-contrast]').innerHTML = `
      <div class="stat"><span>Contrast with white text</span><strong>${white.toFixed(2)} : 1 · ${grade(white)}</strong></div>
      <div class="stat"><span>Contrast with black text</span><strong>${black.toFixed(2)} : 1 · ${grade(black)}</strong></div>`;
    pick.value = hex;
  }
  input.addEventListener('input', () => {
    const rgb = parseColor(input.value);
    if (rgb) { setStatus(status, ''); show(rgb); } else setStatus(status, 'Enter a colour like #ff8800, rgb(255 136 0) or hsl(32 100% 50%)', true);
  });
  pick.addEventListener('input', () => { input.value = pick.value; show(hexToRgb(pick.value)); setStatus(status, ''); });
  $(panel, '[data-rows]').addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) copyText(b.dataset.copy); });
  show(hexToRgb('#2563eb'));
  return {};
}
