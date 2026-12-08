import { html, esc, $ } from '../lib/ui.js';

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;

export function countWords(text) {
  if (segmenter) {
    const words = [];
    for (const s of segmenter.segment(text)) if (s.isWordLike) words.push(s.segment);
    return words;
  }
  return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || [];
}

const minutes = (n, wpm) => {
  const m = n / wpm;
  if (n === 0) return '0 min';
  return m < 1 ? `${Math.max(1, Math.round(m * 60))} sec` : `${Math.round(m)} min`;
};

export function mount(root) {
  const panel = html(`
    <div class="panel stack">
      <textarea class="textarea" data-in rows="12" placeholder="Type or paste text here"></textarea>
      <div class="stats" data-stats></div>
      <div data-top></div>
    </div>`);
  root.appendChild(panel);
  const input = $(panel, '[data-in]');

  function render() {
    const t = input.value;
    const words = countWords(t);
    const sentences = (t.match(/[^.!?。！？]+[.!?。！？]+(\s|$)/g) || []).length || (t.trim() ? 1 : 0);
    const paragraphs = t.split(/\n\s*\n/).filter((p) => p.trim()).length;
    const stat = (label, v) => `<div class="stat"><span>${label}</span><strong>${v}</strong></div>`;
    $(panel, '[data-stats]').innerHTML = [
      stat('Words', words.length.toLocaleString()),
      stat('Characters', [...t].length.toLocaleString()),
      stat('Without spaces', [...t.replace(/\s/g, '')].length.toLocaleString()),
      stat('Sentences', sentences.toLocaleString()),
      stat('Paragraphs', paragraphs.toLocaleString()),
      stat('Lines', (t ? t.split(/\r?\n/).length : 0).toLocaleString()),
      stat('Reading time', minutes(words.length, 238)),
      stat('Speaking time', minutes(words.length, 150)),
    ].join('');

    const freq = new Map();
    for (const w of words) {
      const k = w.toLowerCase();
      if (k.length > 3) freq.set(k, (freq.get(k) || 0) + 1);
    }
    const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 12);
    $(panel, '[data-top]').innerHTML = top.length
      ? `<p class="muted" style="margin:0 0 6px">Most used words (longer than 3 letters)</p>${top.map(([w, n]) => `<span class="chip">${esc(w)} · ${n}</span>`).join('')}`
      : '';
  }

  input.addEventListener('input', render);
  render();
  input.focus();
  return { acceptText: (t) => { input.value = t; render(); } };
}
