import QRCode from 'qrcode';
import { html, setStatus, download, $ } from '../lib/ui.js';

const wifiEscape = (s) => s.replace(/([\\;,:"])/g, '\\$1');

export function wifiString({ ssid, password, security, hidden }) {
  const t = security === 'nopass' ? 'nopass' : security;
  return `WIFI:T:${t};S:${wifiEscape(ssid)};${t === 'nopass' ? '' : `P:${wifiEscape(password)};`}${hidden ? 'H:true;' : ''};`;
}

export function mount(root) {
  const panel = html(`
    <div class="panel">
      <div class="split">
        <div class="stack">
          <div class="tabs" role="group" aria-label="Content type">
            <button type="button" class="tab is-active" data-mode="text">Text / link</button>
            <button type="button" class="tab" data-mode="wifi">Wi-Fi</button>
          </div>
          <label class="field" data-for="text">Text or URL
            <textarea class="textarea" rows="4" data-text placeholder="https://example.com" style="min-height:110px"></textarea>
          </label>
          <div data-for="wifi" class="stack" hidden>
            <label class="field">Network name (SSID)<input class="input" data-ssid /></label>
            <label class="field">Password<input class="input" data-pass type="text" autocomplete="off" /></label>
            <div class="grid-2">
              <label class="field">Security
                <select class="select" data-sec><option value="WPA">WPA / WPA2 / WPA3</option><option value="WEP">WEP</option><option value="nopass">None</option></select>
              </label>
              <label class="check" style="align-self:end;padding-bottom:10px"><input type="checkbox" data-hidden> Hidden network</label>
            </div>
          </div>
          <div class="grid-2">
            <label class="field">Error correction
              <select class="select" data-ecl>
                <option value="L">Low (7%)</option><option value="M" selected>Medium (15%)</option>
                <option value="Q">Quartile (25%)</option><option value="H">High (30%)</option>
              </select>
            </label>
            <label class="field">Size (px)<input class="input" type="number" min="128" max="2048" step="32" value="512" data-size /></label>
          </div>
          <div class="grid-2">
            <label class="field">Foreground<input class="input" type="color" value="#0f172a" data-fg style="height:42px;padding:4px" /></label>
            <label class="field">Background<input class="input" type="color" value="#ffffff" data-bg style="height:42px;padding:4px" /></label>
          </div>
        </div>
        <div class="stack">
          <div class="canvas-stage" style="min-height:300px"><canvas data-canvas aria-label="QR code preview"></canvas></div>
          <div class="row">
            <button type="button" class="btn btn--primary" data-png>Download PNG</button>
            <button type="button" class="btn btn--secondary" data-svg>Download SVG</button>
          </div>
          <div class="status" data-status></div>
        </div>
      </div>
    </div>`);
  root.appendChild(panel);
  const canvas = $(panel, '[data-canvas]');
  const status = $(panel, '[data-status]');
  let mode = 'text';

  const content = () =>
    mode === 'wifi'
      ? $(panel, '[data-ssid]').value.trim() && wifiString({ ssid: $(panel, '[data-ssid]').value, password: $(panel, '[data-pass]').value, security: $(panel, '[data-sec]').value, hidden: $(panel, '[data-hidden]').checked })
      : $(panel, '[data-text]').value;
  const options = () => ({
    errorCorrectionLevel: $(panel, '[data-ecl]').value,
    width: Math.min(2048, Math.max(128, +$(panel, '[data-size]').value || 512)),
    margin: 2,
    color: { dark: $(panel, '[data-fg]').value, light: $(panel, '[data-bg]').value },
  });

  async function render() {
    const text = content();
    if (!text) {
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      setStatus(status, mode === 'wifi' ? 'Enter the network name.' : 'Enter text or a link.');
      return false;
    }
    try {
      await QRCode.toCanvas(canvas, text, options());
      canvas.style.width = '260px';
      canvas.style.height = '260px';
      setStatus(status, '');
      return true;
    } catch (err) {
      setStatus(status, `Cannot make a QR code: ${err.message}`, true);
      return false;
    }
  }

  panel.querySelectorAll('[data-mode]').forEach((t) =>
    t.addEventListener('click', () => {
      mode = t.dataset.mode;
      panel.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-active', x === t));
      panel.querySelectorAll('[data-for]').forEach((x) => { x.hidden = x.dataset.for !== mode; });
      render();
    }),
  );
  panel.addEventListener('input', render);
  panel.addEventListener('change', render);
  $(panel, '[data-png]').addEventListener('click', async () => {
    if (await render()) canvas.toBlob((b) => b && download(b, 'qr-code.png'), 'image/png');
  });
  $(panel, '[data-svg]').addEventListener('click', async () => {
    const text = content();
    if (!text) return render();
    try {
      const svg = await QRCode.toString(text, { ...options(), type: 'svg' });
      download(svg, 'qr-code.svg', 'image/svg+xml');
    } catch (err) {
      setStatus(status, err.message, true);
    }
  });

  render();
  return { acceptText: (t) => { $(panel, '[data-text]').value = t; render(); } };
}
