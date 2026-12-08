// Myers O((N+M)D) line diff. Returns [{op: 'eq'|'add'|'del', line}] in order.

export function diffLines(a, b, maxD = 4000) {
  // Trim the shared start and end first; most edits are small.
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const A = a.slice(pre, a.length - suf);
  const B = b.slice(pre, b.length - suf);
  const head = a.slice(0, pre).map((line) => ({ op: 'eq', line }));
  const tail = a.slice(a.length - suf).map((line) => ({ op: 'eq', line }));

  const n = A.length, m = B.length, max = n + m;
  if (max === 0) return [...head, ...tail];
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const snaps = [];
  let D = -1;
  for (let d = 0; d <= max; d++) {
    if (d > maxD) throw new Error('The texts are too different to compare line by line');
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && A[x] === B[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) { D = d; break; }
    }
    snaps.push(v.slice(off - d, off + d + 1));
    if (D >= 0) break;
  }

  const ops = [];
  let x = n, y = m;
  for (let d = D; d > 0; d--) {
    const prev = snaps[d - 1];
    const get = (kk) => prev[kk + d - 1];
    const k = x - y;
    const down = k === -d || (k !== d && get(k - 1) < get(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = get(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { ops.push({ op: 'eq', line: A[x - 1] }); x--; y--; }
    if (down) ops.push({ op: 'add', line: B[y - 1] });
    else ops.push({ op: 'del', line: A[x - 1] });
    x = prevX; y = prevY;
  }
  while (x > 0 && y > 0) { ops.push({ op: 'eq', line: A[x - 1] }); x--; y--; }
  ops.reverse();
  return [...head, ...ops, ...tail];
}
