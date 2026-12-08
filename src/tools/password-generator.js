import { html, esc, copyText, setStatus, $ } from '../lib/ui.js';

const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.<>?/~',
};
const AMBIGUOUS = /[Il1O0o|`'"]/g;

/** Uniform random integer in [0, max) using rejection sampling (no modulo bias). */
export function randInt(max) {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let x;
  do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
  return x % max;
}

/** Generates a password that contains at least one character from each chosen set. */
export function generate(length, chosen, avoidAmbiguous) {
  const pools = chosen.map((k) => (avoidAmbiguous ? SETS[k].replace(AMBIGUOUS, '') : SETS[k]));
  if (!pools.length) throw new Error('Pick at least one character type');
  if (length < pools.length) throw new Error(`Length must be at least ${pools.length} for the chosen types`);
  const all = pools.join('');
  const chars = pools.map((p) => p[randInt(p.length)]);
  while (chars.length < length) chars.push(all[randInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) { const j = randInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return { password: chars.join(''), bits: Math.floor(length * Math.log2(all.length)) };
}

const strength = (bits) => (bits < 50 ? 'Weak' : bits < 70 ? 'Fair' : bits < 100 ? 'Strong' : 'Very strong');

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <div class="output-hero">
        <span class="big-mono" data-pw></span>
        <div class="row">
          <button type="button" class="btn btn--secondary btn--sm" data-copy>Copy</button>
          <button type="button" class="btn btn--primary btn--sm" data-regen>New password</button>
        </div>
      </div>
      <p class="muted" data-strength style="margin:0"></p>
      <label class="field">Length: <span data-lv>20</span>
        <input type="range" min="6" max="64" value="20" data-len />
      </label>
      <div class="check-row">
        <label class="check"><input type="checkbox" data-set="lower" checked> a-z</label>
        <label class="check"><input type="checkbox" data-set="upper" checked> A-Z</label>
        <label class="check"><input type="checkbox" data-set="digits" checked> 0-9</label>
        <label class="check"><input type="checkbox" data-set="symbols" checked> Symbols</label>
        <label class="check"><input type="checkbox" data-amb> Avoid look-alikes (l, 1, O, 0)</label>
      </div>
      <div class="row">
        <button type="button" class="btn btn--ghost btn--sm" data-bulk>Make 10 at once</button>
      </div>
      <pre class="code-pre" data-list hidden></pre>
      <div class="status" data-status></div>
    </div>`);
  root.appendChild(panel);
  const status = $(panel, '[data-status]');
  const opts = () => ({
    length: +$(panel, '[data-len]').value,
    sets: Array.from(panel.querySelectorAll('[data-set]:checked')).map((c) => c.dataset.set),
    amb: $(panel, '[data-amb]').checked,
  });

  function regen() {
    const o = opts();
    try {
      const { password, bits } = generate(o.length, o.sets, o.amb);
      $(panel, '[data-pw]').textContent = password;
      $(panel, '[data-strength]').textContent = `${strength(bits)} · about ${bits} bits of randomness`;
      setStatus(status, '');
    } catch (err) {
      setStatus(status, err.message, true);
    }
  }

  $(panel, '[data-len]').addEventListener('input', (e) => { $(panel, '[data-lv]').textContent = e.target.value; regen(); });
  panel.querySelectorAll('input[type=checkbox]').forEach((c) => c.addEventListener('change', regen));
  $(panel, '[data-regen]').addEventListener('click', regen);
  $(panel, '[data-copy]').addEventListener('click', () => copyText($(panel, '[data-pw]').textContent));
  $(panel, '[data-bulk]').addEventListener('click', () => {
    const o = opts();
    try {
      const list = Array.from({ length: 10 }, () => generate(o.length, o.sets, o.amb).password);
      const pre = $(panel, '[data-list]');
      pre.innerHTML = list.map(esc).join('\n');
      pre.hidden = false;
    } catch (err) {
      setStatus(status, err.message, true);
    }
  });

  regen();
  return {};
}
