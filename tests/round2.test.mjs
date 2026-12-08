import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { tools } from '../src/data/tools.js';
import { CASES, words } from '../src/tools/case-converter.js';
import { OPS } from '../src/tools/line-tools.js';
import { replaceAll } from '../src/tools/find-replace.js';
import { parseCsv, csvToJson, jsonToCsv, detectDelimiter } from '../src/tools/csv-json.js';
import { decodeJwt } from '../src/tools/jwt-decoder.js';
import { uuidv4 } from '../src/tools/uuid-generator.js';
import { parseTimestamp } from '../src/tools/timestamp-converter.js';
import { findMatches } from '../src/tools/regex-tester.js';
import { digestHex } from '../src/tools/hash-generator.js';
import { CALCS } from '../src/tools/percentage-calculator.js';
import { daysBetween, ymd, workdays } from '../src/tools/date-calculator.js';
import { parseColor, rgbToHex, rgbToHsl, hslToRgb, contrast } from '../src/tools/color-converter.js';
import { unpredictPng, compressPdf } from '../src/lib/pdf-compress.js';
import { toUserSpace, visibleSize } from '../src/tools/pdf-page-numbers.js';
import { targetSize } from '../src/tools/image-resize.js';
import { moveItem } from '../src/lib/ui.js';

test('page numbers land in the visible bottom-left corner on rotated pages', () => {
  const box = { x: 0, y: 0, width: 600, height: 800 };
  // Visible bottom-left (10,10). After undoing the rotation it must be the user-space point
  // that the viewer shows at bottom-left.
  const view = (rot, p) => { // user space -> visible frame (inverse of toUserSpace)
    const { w: VW, h: VH } = visibleSize(rot, box);
    if (rot === 90) return { x: p.y, y: box.width - p.x };
    if (rot === 180) return { x: box.width - p.x, y: box.height - p.y };
    if (rot === 270) return { x: box.height - p.y, y: p.x, VW, VH };
    return p;
  };
  for (const rot of [0, 90, 180, 270]) {
    const p = toUserSpace(rot, box, 10, 10);
    const v = view(rot, p);
    assert.equal(Math.round(v.x), 10, `rot ${rot}`);
    assert.equal(Math.round(v.y), 10, `rot ${rot}`);
    assert.equal(p.angle, rot);
  }
  assert.deepEqual(visibleSize(90, box), { w: 800, h: 600 });
  assert.deepEqual(toUserSpace(0, { x: 5, y: 7, width: 100, height: 100 }, 1, 1), { x: 6, y: 8, angle: 0 });
});

test('batch resize fits inside the box and never enlarges', () => {
  assert.deepEqual(targetSize(4000, 3000, { mode: 'px', w: 1920, h: 0, fit: true }), [1920, 1440]);
  assert.deepEqual(targetSize(3000, 4000, { mode: 'px', w: 1920, h: 1080, fit: true }), [810, 1080]);
  assert.deepEqual(targetSize(800, 600, { mode: 'px', w: 1920, h: 0, fit: true }), [800, 600]);
  assert.deepEqual(targetSize(800, 600, { mode: 'px', w: 100, h: 50, fit: false }), [100, 50]);
  assert.deepEqual(targetSize(801, 601, { mode: 'pct', pct: 50 }), [401, 301]);
});

test('moveItem reorders', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
});

test('PNG predictor decoding reverses every filter type', () => {
  const w = 5, h = 6, bpp = 3, rowLen = w * bpp;
  const img = Uint8Array.from({ length: rowLen * h }, () => Math.floor(Math.random() * 256));
  const enc = new Uint8Array((rowLen + 1) * h);
  for (let r = 0; r < h; r++) {
    const type = r % 5;
    enc[r * (rowLen + 1)] = type;
    for (let i = 0; i < rowLen; i++) {
      const x = img[r * rowLen + i];
      const a = i >= bpp ? img[r * rowLen + i - bpp] : 0;
      const b = r > 0 ? img[(r - 1) * rowLen + i] : 0;
      const c = r > 0 && i >= bpp ? img[(r - 1) * rowLen + i - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][type];
      enc[r * (rowLen + 1) + 1 + i] = (x - pred) & 0xff;
    }
  }
  assert.deepEqual(unpredictPng(enc, 3, 8, w), img);
});

test('compressPdf deflates uncompressed streams and keeps the PDF valid', async () => {
  const { PDFDocument: D, PDFRawStream, PDFName } = await import('pdf-lib');
  const doc = await D.create();
  const page = doc.addPage();
  const content = 'BT /F1 12 Tf 72 712 Td (hello) Tj ET\n'.repeat(400);
  const ref = doc.context.register(PDFRawStream.of(doc.context.obj({}), new TextEncoder().encode(content)));
  page.node.set(PDFName.of('Contents'), ref);
  const src = await doc.save({ useObjectStreams: false });
  const { bytes, stats } = await compressPdf(src);
  assert.ok(stats.streamsDeflated >= 1);
  assert.ok(bytes.length < src.length / 3, `${bytes.length} vs ${src.length}`);
  assert.equal((await D.load(bytes)).getPageCount(), 1);
});

const root = fileURLToPath(new URL('..', import.meta.url));

// ---------- guards ----------
test('no garbled (double-encoded) characters in source files', () => {
  const bad = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (['.astro', '.js', '.mjs', '.css', '.json', '.webmanifest'].includes(extname(name))) {
        const text = readFileSync(full, 'utf8');
        if (/â€|â†|Â·|Ã[\u0080-\u00bf]|\uFFFD/.test(text)) bad.push(full.slice(root.length));
      }
    }
  };
  ['src', 'public', 'scripts'].forEach((d) => walk(join(root, d)));
  assert.deepEqual(bad, []);
});

test('every tool in the list has a module with mount(), and no module is orphaned', async () => {
  const files = readdirSync(join(root, 'src/tools')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort();
  assert.deepEqual(files, tools.map((t) => t.slug).sort());
  for (const slug of files) {
    const mod = await import(`../src/tools/${slug}.js`);
    assert.equal(typeof mod.mount, 'function', slug);
  }
  assert.equal(new Set(tools.map((t) => t.slug)).size, tools.length, 'duplicate slugs');
});

// ---------- PDF ----------
test('rotate, delete pages and page numbers work with pdf-lib', async () => {
  const { degrees, StandardFonts } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  for (let i = 0; i < 5; i++) doc.addPage([300, 400]);
  doc.getPages()[2].setRotation(degrees((doc.getPages()[2].getRotation().angle + 270) % 360)); // page 3
  [4, 2].forEach((n) => doc.removePage(n - 1)); // pages 1, 3, 5 remain; page 3 is now second
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.getPages().forEach((p, i) => p.drawText(`Page ${i + 1}`, { x: 10, y: 10, size: 10, font }));
  const back = await PDFDocument.load(await doc.save({ useObjectStreams: true }));
  assert.equal(back.getPageCount(), 3);
  assert.equal(back.getPages()[1].getRotation().angle, 270);
});

// ---------- text ----------
test('case converter', () => {
  const s = 'hello world-of_DEB tools';
  assert.equal(CASES.upper.fn(s), 'HELLO WORLD-OF_DEB TOOLS');
  assert.equal(CASES.camel.fn(s), 'helloWorldOfDebTools');
  assert.equal(CASES.pascal.fn(s), 'HelloWorldOfDebTools');
  assert.equal(CASES.snake.fn(s), 'hello_world_of_deb_tools');
  assert.equal(CASES.kebab.fn('myHTTPServer v2'), 'my-http-server-v2');
  assert.equal(CASES.constant.fn('maxValue'), 'MAX_VALUE');
  assert.equal(CASES.title.fn('the lord of the rings'), 'The Lord of the Rings');
  assert.equal(CASES.sentence.fn('HELLO THERE. how are you? fine'), 'Hello there. How are you? Fine');
  assert.deepEqual(words('parseJSONData'), ['parse', 'JSON', 'Data']);
});

test('line tools', () => {
  const l = ['b', 'a10', 'a2', '', 'b', ' B '];
  assert.deepEqual(OPS.sortAz.fn(['b', 'a10', 'a2']), ['a2', 'a10', 'b']);
  assert.deepEqual(OPS.dedupe.fn(l), ['b', 'a10', 'a2', '', ' B ']);
  assert.deepEqual(OPS.dedupeCi.fn(['A', 'a', 'b']), ['A', 'b']);
  assert.deepEqual(OPS.noEmpty.fn(l).length, 5);
  assert.deepEqual(OPS.trim.fn([' x ']), ['x']);
  assert.deepEqual(OPS.unnumber.fn(OPS.number.fn(['x', 'y'])), ['x', 'y']);
  const sh = OPS.shuffle.fn(['1', '2', '3', '4']);
  assert.deepEqual([...sh].sort(), ['1', '2', '3', '4']);
});

test('find and replace', () => {
  assert.deepEqual(replaceAll('Cat cat CAT', 'cat', 'dog'), { text: 'dog dog dog', count: 3 });
  assert.deepEqual(replaceAll('Cat cat', 'cat', 'dog', { caseSensitive: true }), { text: 'Cat dog', count: 1 });
  assert.deepEqual(replaceAll('cat concat', 'cat', 'X', { wholeWord: true }), { text: 'X concat', count: 1 });
  assert.equal(replaceAll('a.b', '.', '-').text, 'a-b'); // plain mode escapes dots
  assert.equal(replaceAll('2024-05-01', '(\\d+)-(\\d+)-(\\d+)', '$3/$2/$1', { regex: true }).text, '01/05/2024');
  assert.equal(replaceAll('x=1', '(?<k>\\w)=(?<v>\\d)', '$<v>=$<k> [$&]', { regex: true }).text, '1=x [x=1]');
  assert.throws(() => replaceAll('a', '(', '', { regex: true }));
});

// ---------- data ----------
test('CSV parsing handles quotes, newlines and separators', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\n"multi\nline",2'), [['a', 'b'], ['x, y', 'say "hi"'], ['multi\nline', '2']]);
  assert.equal(detectDelimiter('a;b;c\n1;2;3'), ';');
  assert.deepEqual(csvToJson('name,qty,ok\nPen,2,true\nInk,,false'), [{ name: 'Pen', qty: 2, ok: true }, { name: 'Ink', qty: '', ok: false }]);
  assert.deepEqual(csvToJson('id\n007', { types: false }), [{ id: '007' }]);
  assert.deepEqual(csvToJson('id\n007'), [{ id: '007' }]); // leading zero is not a number
  assert.throws(() => parseCsv('"open'));
});

test('JSON to CSV round-trips', () => {
  const data = [{ a: 'x, y', b: 1 }, { a: 'q"uote', c: true }];
  const csv = jsonToCsv(data);
  assert.equal(csv, 'a,b,c\r\n"x, y",1,\r\n"q""uote",,true');
  assert.deepEqual(csvToJson(csv), [{ a: 'x, y', b: 1, c: '' }, { a: 'q"uote', b: '', c: true }]);
  assert.throws(() => jsonToCsv([1, 2]));
});

// ---------- developer ----------
test('JWT decoding', () => {
  const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const tok = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: 'me', exp: 2000000000, name: 'Dé' })}.sig`;
  const r = decodeJwt(`Bearer ${tok}`);
  assert.equal(r.header.alg, 'HS256');
  assert.equal(r.payload.name, 'Dé');
  assert.throws(() => decodeJwt('abc'));
  assert.throws(() => decodeJwt('a.b.c'));
});

test('UUID v4 format and uniqueness', () => {
  const set = new Set(Array.from({ length: 2000 }, uuidv4));
  assert.equal(set.size, 2000);
  for (const u of set) assert.match(u, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('timestamps: seconds, milliseconds, microseconds', () => {
  assert.equal(parseTimestamp('1700000000').date.toISOString(), '2023-11-14T22:13:20.000Z');
  assert.equal(parseTimestamp('1700000000123').unit, 'milliseconds');
  assert.equal(parseTimestamp('1700000000123456').unit, 'microseconds');
  assert.equal(parseTimestamp('1700000000123456').date.getTime(), 1700000000123); // Date keeps whole ms
  assert.throws(() => parseTimestamp('soon'));
});

test('regex matches, including empty matches without hanging', () => {
  const m = findMatches('(\\w+)@(\\w+)', 'i', 'a@b, C@D');
  assert.deepEqual(m.map((x) => [x.text, x.index, x.groups]), [['a@b', 0, ['a', 'b']], ['C@D', 5, ['C', 'D']]]);
  assert.equal(findMatches('x*', '', 'abc').length, 4);
  assert.deepEqual(findMatches('(?<y>\\d{4})', '', 'in 2024').map((x) => x.named.y), ['2024']);
});

// ---------- security ----------
test('hashes match known values', async () => {
  const abc = new TextEncoder().encode('abc');
  assert.equal(await digestHex('SHA-256', abc), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(await digestHex('SHA-1', abc), 'a9993e364706816aba3e25717850c26c9cd0d89d');
});

// ---------- utilities ----------
test('percentages', () => {
  const c = Object.fromEntries(CALCS.map((x) => [x.id, x]));
  assert.equal(c.of.calc(20, 150), 30);
  assert.equal(c.is.calc(30, 150), 20);
  assert.equal(c.change.calc(80, 100), 25);
  assert.equal(c.change.out(c.change.calc(100, 80)), '-20% decrease');
  assert.equal(c.add.calc(18, 100), 118);
  assert.equal(c.sub.calc(25, 200), 150);
});

test('dates', () => {
  const d = (y, m, dd) => new Date(y, m - 1, dd);
  assert.equal(daysBetween(d(2024, 1, 1), d(2025, 1, 1)), 366);
  assert.equal(daysBetween(d(2024, 3, 30), d(2024, 3, 31)), 1); // across a DST change in many zones
  assert.deepEqual(ymd(d(2000, 1, 31), d(2000, 3, 1)), { y: 0, m: 1, d: 1 });
  assert.deepEqual(ymd(d(1990, 6, 15), d(2024, 6, 14)), { y: 33, m: 11, d: 30 });
  assert.equal(workdays(d(2024, 6, 3), d(2024, 6, 10)), 5); // Mon to next Mon
});

test('colours', () => {
  assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255 });
  assert.deepEqual(parseColor('rgb(37, 99, 235)'), { r: 37, g: 99, b: 235 });
  assert.deepEqual(parseColor('rgb(37 99 235)'), { r: 37, g: 99, b: 235 });
  assert.equal(rgbToHex(parseColor('hsl(0, 100%, 50%)')), '#ff0000');
  assert.equal(parseColor('rgb(300,0,0)'), null);
  assert.equal(parseColor('banana'), null);
  for (let i = 0; i < 500; i++) {
    const c = { r: Math.floor(Math.random() * 256), g: Math.floor(Math.random() * 256), b: Math.floor(Math.random() * 256) };
    const back = hslToRgb(rgbToHsl(c));
    for (const k of ['r', 'g', 'b']) assert.ok(Math.abs(back[k] - c[k]) <= 4, `${JSON.stringify(c)} -> ${JSON.stringify(back)}`);
  }
  assert.equal(contrast({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }).toFixed(0), '21');
});
