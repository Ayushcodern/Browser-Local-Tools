import { html, esc, setStatus, copyText, $ } from '../lib/ui.js';
import { base64ToBytes } from './base64.js';

export function decodeJwt(token) {
  const parts = token.trim().replace(/^Bearer\s+/i, '').split('.');
  if (parts.length < 2 || parts.length > 3) throw new Error('A JWT has 3 parts separated by dots');
  const part = (s, name) => {
    try { return JSON.parse(new TextDecoder().decode(base64ToBytes(s))); }
    catch { throw new Error(`The ${name} is not valid Base64URL JSON`); }
  };
  return { header: part(parts[0], 'header'), payload: part(parts[1], 'payload'), signature: parts[2] || '' };
}

const TIME_CLAIMS = { exp: 'Expires', iat: 'Issued', nbf: 'Not valid before', auth_time: 'Signed in' };

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <textarea class="textarea mono" rows="5" data-in placeholder="Paste a JWT (eyJ...)"></textarea>
      <div class="status" data-status></div>
      <div data-result hidden class="stack">
        <div class="stats" data-times></div>
        <div class="split">
          <div class="stack"><h3 style="margin:0">Header</h3><pre class="code-pre" data-h></pre></div>
          <div class="stack"><h3 style="margin:0">Payload</h3><pre class="code-pre" data-p></pre></div>
        </div>
        <div class="row"><button type="button" class="btn btn--secondary btn--sm" data-copy>Copy payload</button></div>
        <p class="muted" style="margin:0">Decoding only reads the token. It does not check the signature, so it does not prove the token is genuine.</p>
      </div>
    </div>`);
  root.appendChild(panel);
  const input = $(panel, '[data-in]');
  const status = $(panel, '[data-status]');

  function run() {
    if (!input.value.trim()) { $(panel, '[data-result]').hidden = true; setStatus(status, ''); return; }
    try {
      const { header, payload } = decodeJwt(input.value);
      $(panel, '[data-h]').textContent = JSON.stringify(header, null, 2);
      $(panel, '[data-p]').textContent = JSON.stringify(payload, null, 2);
      const now = Date.now() / 1000;
      const times = Object.entries(TIME_CLAIMS).filter(([k]) => typeof payload[k] === 'number')
        .map(([k, label]) => `<div class="stat"><span>${label} (${k})</span><strong>${esc(new Date(payload[k] * 1000).toLocaleString())}</strong></div>`);
      if (typeof payload.exp === 'number') {
        const left = payload.exp - now;
        const human = (s) => (s > 86400 ? `${Math.round(s / 86400)} days` : s > 3600 ? `${Math.round(s / 3600)} hours` : `${Math.max(1, Math.round(s / 60))} minutes`);
        times.unshift(`<div class="stat"><span>Status</span><strong style="color:${left > 0 ? 'var(--ok)' : 'var(--danger)'}">${left > 0 ? `Valid for ${human(left)}` : `Expired ${human(-left)} ago`}</strong></div>`);
      }
      $(panel, '[data-times]').innerHTML = times.join('');
      $(panel, '[data-result]').hidden = false;
      setStatus(status, `Algorithm: ${header.alg ?? 'not set'}${header.typ ? ` · Type: ${header.typ}` : ''}`);
    } catch (err) {
      $(panel, '[data-result]').hidden = true;
      setStatus(status, err.message, true);
    }
  }
  input.addEventListener('input', run);
  $(panel, '[data-copy]').addEventListener('click', () => copyText($(panel, '[data-p]').textContent));
  return { acceptText: (t) => { input.value = t; run(); } };
}
