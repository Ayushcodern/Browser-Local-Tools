import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { stripJpeg, stripPng, stripWebp, readExif } from '../src/lib/metadata.js';
import { diffLines } from '../src/lib/diff.js';
import { parseRanges } from '../src/tools/pdf-split.js';
import { convert } from '../src/tools/unit-converter.js';
import { bytesToBase64, base64ToBytes } from '../src/tools/base64.js';
import { generate } from '../src/tools/password-generator.js';
import { wifiString } from '../src/tools/qr-generator.js';
import { describeJsonError, findJsonError } from '../src/tools/json-formatter.js';

// ---------- helpers to build test images ----------
const be16 = (n) => [(n >> 8) & 0xff, n & 0xff];
const be32 = (n) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const str = (s) => [...s].map((c) => c.charCodeAt(0));

/** Big-endian TIFF with Orientation, Make "Canon", and a GPS IFD pointer. */
function tiff(orientation) {
  const make = str('Canon\0');
  const entries = 3;
  const ifdSize = 2 + entries * 12 + 4;
  const makeOff = 8 + ifdSize;
  const gpsOff = makeOff + make.length;
  return [
    ...str('MM'), 0, 42, ...be32(8),
    ...be16(entries),
    ...be16(0x010f), ...be16(2), ...be32(make.length), ...be32(makeOff),
    ...be16(0x0112), ...be16(3), ...be32(1), ...be16(orientation), 0, 0,
    ...be16(0x8825), ...be16(4), ...be32(1), ...be32(gpsOff),
    ...be32(0),
    ...make,
    ...be16(0), ...be32(0), // empty GPS IFD
  ];
}
function jpeg(orientation) {
  const exif = [...str('Exif\0\0'), ...tiff(orientation)];
  const seg = (m, body) => [0xff, m, ...be16(body.length + 2), ...body];
  return new Uint8Array([
    0xff, 0xd8,
    ...seg(0xe0, str('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),
    ...seg(0xe1, exif),
    ...seg(0xe2, str('ICC_PROFILE\0fake')),
    ...seg(0xfe, str('secret comment')),
    ...seg(0xdb, new Array(65).fill(1)),
    0xff, 0xda, 0x00, 0x08, 1, 2, 3, 4, 5, 6, 0xaa, 0xbb, 0xcc, 0xff, 0xd9,
  ]);
}
const segmentsOf = (bytes) => {
  const out = [];
  let i = 2;
  while (i < bytes.length) {
    const m = bytes[i + 1];
    if (m === 0xda) { out.push('SOS'); break; }
    out.push(m.toString(16));
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
  }
  return out;
};

// ---------- metadata ----------
test('JPEG: EXIF, GPS and comment removed; ICC, tables and scan data kept', () => {
  const src = jpeg(1);
  const r = stripJpeg(src);
  assert.deepEqual(segmentsOf(r.bytes), ['e0', 'e2', 'db', 'SOS']);
  assert.equal(r.info.gps, true);
  assert.equal(r.info.make, 'Canon');
  assert.equal(r.keptOrientation, false);
  assert.ok(r.removed.includes('EXIF / XMP') && r.removed.includes('Comment'));
  // Scan data copied byte for byte
  const tail = (b) => Array.from(b.subarray(b.length - 15));
  assert.deepEqual(tail(r.bytes), tail(src));
  assert.ok(!Buffer.from(r.bytes).includes('Canon'));
});

test('JPEG: rotated photo keeps only an orientation tag', () => {
  const r = stripJpeg(jpeg(6));
  assert.deepEqual(segmentsOf(r.bytes), ['e0', 'e1', 'e2', 'db', 'SOS']);
  assert.equal(r.keptOrientation, true);
  const app1 = r.bytes.subarray(r.bytes.indexOf(0xe1) - 1);
  const t = app1.subarray(10, 36);
  const info = readExif(t);
  assert.equal(info.orientation, 6);
  assert.equal(info.gps, false);
  assert.equal(info.make, '');
});

test('PNG: text, time and EXIF chunks removed', () => {
  const chunk = (type, data) => [...be32(data.length), ...str(type), ...data, 0, 0, 0, 0];
  const png = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk('IHDR', new Array(13).fill(0)),
    ...chunk('tEXt', str('Author\0Me')),
    ...chunk('eXIf', tiff(1)),
    ...chunk('tIME', new Array(7).fill(0)),
    ...chunk('IDAT', [1, 2, 3]),
    ...chunk('IEND', []),
  ]);
  const r = stripPng(png);
  const s = Buffer.from(r.bytes).toString('latin1');
  assert.ok(s.includes('IHDR') && s.includes('IDAT') && s.includes('IEND'));
  assert.ok(!s.includes('tEXt') && !s.includes('eXIf') && !s.includes('tIME'));
  assert.equal(r.info.gps, true);
});

test('WebP: EXIF/XMP chunks removed, VP8X flags cleared, RIFF size updated', () => {
  const le32 = (n) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
  const chunk = (id, data) => [...str(id), ...le32(data.length), ...data, ...(data.length & 1 ? [0] : [])];
  const body = [...str('WEBP'), ...chunk('VP8X', [0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0]), ...chunk('VP8 ', [9, 9, 9]), ...chunk('EXIF', tiff(1)), ...chunk('XMP ', str('<x/>'))];
  const webp = new Uint8Array([...str('RIFF'), ...le32(body.length), ...body]);
  const r = stripWebp(webp);
  const s = Buffer.from(r.bytes).toString('latin1');
  assert.ok(!s.includes('EXIF') && !s.includes('XMP '));
  assert.equal(r.bytes[20] & 0x0c, 0);
  const riff = r.bytes[4] | (r.bytes[5] << 8) | (r.bytes[6] << 16) | (r.bytes[7] << 24);
  assert.equal(riff, r.bytes.length - 8);
});

// ---------- diff ----------
test('diff: finds added, removed and unchanged lines', () => {
  const ops = diffLines(['a', 'b', 'c', 'd'], ['a', 'x', 'c', 'd', 'e']);
  assert.deepEqual(ops.map((o) => o.op + o.line), ['eqa', 'delb', 'addx', 'eqc', 'eqd', 'adde']);
  assert.deepEqual(diffLines([], []), []);
  assert.deepEqual(diffLines(['a'], []).map((o) => o.op), ['del']);
});

test('diff: rebuilding both sides from ops matches inputs (random)', () => {
  for (let t = 0; t < 200; t++) {
    const rand = () => Array.from({ length: Math.floor(Math.random() * 30) }, () => 'abcde'[Math.floor(Math.random() * 5)]);
    const a = rand(), b = rand();
    const ops = diffLines(a, b);
    assert.deepEqual(ops.filter((o) => o.op !== 'add').map((o) => o.line), a);
    assert.deepEqual(ops.filter((o) => o.op !== 'del').map((o) => o.line), b);
  }
});

// ---------- PDF ----------
test('page ranges parse and reject bad input', () => {
  assert.deepEqual(parseRanges('1-3, 5, 8-', 10), [[1, 3], [5, 5], [8, 10]]);
  assert.deepEqual(parseRanges('-2', 10), [[1, 2]]);
  assert.throws(() => parseRanges('0', 10));
  assert.throws(() => parseRanges('4-2', 10));
  assert.throws(() => parseRanges('11', 10));
  assert.throws(() => parseRanges('abc', 10));
});

test('pdf-lib merge and split produce the expected page counts', async () => {
  const make = async (n) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage(); return d.save(); };
  const out = await PDFDocument.create();
  for (const bytes of [await make(2), await make(3)]) {
    const src = await PDFDocument.load(bytes);
    (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
  }
  const merged = await PDFDocument.load(await out.save({ useObjectStreams: true }));
  assert.equal(merged.getPageCount(), 5);
  const part = await PDFDocument.create();
  (await part.copyPages(merged, [1, 2])).forEach((p) => part.addPage(p));
  assert.equal((await PDFDocument.load(await part.save())).getPageCount(), 2);
});

// ---------- small tools ----------
test('unit conversions', () => {
  assert.equal(convert('Length', 1, 'mi', 'km'), 1.609344);
  assert.equal(convert('Temperature', 100, '°C', '°F'), 212);
  assert.ok(Math.abs(convert('Temperature', 32, '°F', 'K') - 273.15) < 1e-9);
  assert.equal(convert('Data', 1, 'GiB', 'MiB'), 1024);
});

test('Base64 round-trips UTF-8 and URL-safe text', () => {
  const bytes = new TextEncoder().encode('DEB ✓ नमस्ते ?>');
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes);
  const safe = bytesToBase64(bytes, true);
  assert.ok(!/[+/=]/.test(safe));
  assert.deepEqual(base64ToBytes(safe), bytes);
  assert.deepEqual(base64ToBytes('data:text/plain;base64,SGk='), new TextEncoder().encode('Hi'));
  assert.throws(() => base64ToBytes('not base64!'));
});

test('passwords have the right length and every chosen character type', () => {
  for (let i = 0; i < 300; i++) {
    const { password } = generate(8, ['lower', 'upper', 'digits', 'symbols'], true);
    assert.equal(password.length, 8);
    assert.match(password, /[a-z]/);
    assert.match(password, /[A-Z]/);
    assert.match(password, /[0-9]/);
    assert.match(password, /[^a-zA-Z0-9]/);
    assert.doesNotMatch(password, /[Il1O0o]/);
  }
  assert.throws(() => generate(3, ['lower', 'upper', 'digits', 'symbols'], false));
  assert.throws(() => generate(10, [], false));
});

test('Wi-Fi QR string escapes special characters', () => {
  assert.equal(wifiString({ ssid: 'My;Net', password: 'p:a"ss', security: 'WPA', hidden: false }), 'WIFI:T:WPA;S:My\\;Net;P:p\\:a\\"ss;;');
  assert.equal(wifiString({ ssid: 'Open', password: 'x', security: 'nopass', hidden: true }), 'WIFI:T:nopass;S:Open;H:true;;');
});

test('JSON errors report a location', () => {
  const text = '{\n  "a": 1,\n  "b": }';
  try { JSON.parse(text); } catch (err) { assert.match(describeJsonError(text, err), /line 3, column 8/); }
  assert.equal(findJsonError('{"a":[1,2,{"b":null}],"c":"x\\u00e9"}'), -1);
  assert.equal(findJsonError('[1,2,]'), 5);
  assert.equal(findJsonError('{"a":1} x'), 8);
  assert.equal(findJsonError('{"a": tru}'), 6);
  // Agrees with JSON.parse on validity (random fuzz)
  const pieces = ['{', '}', '[', ']', ',', ':', '"k"', '1', '-0.5e2', 'true', 'null', ' ', '01', '"\\x"'];
  for (let t = 0; t < 3000; t++) {
    const s = Array.from({ length: 1 + Math.floor(Math.random() * 8) }, () => pieces[Math.floor(Math.random() * pieces.length)]).join('');
    let ok = true;
    try { JSON.parse(s); } catch { ok = false; }
    assert.equal(findJsonError(s) === -1, ok, s);
  }
});
