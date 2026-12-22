'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { convert, format } = require('../scripts/update-holidays.cjs');

const HEADER = '国民の祝日・休日月日,国民の祝日・休日名称\r\n';
const ROWS = Array.from({ length: 8 }, (_, i) => `2026/${i + 1}/1,架空休日`);
const RETRIEVED = '2026-12-22';
const fromCsv = (raw, ...args) => convert(Buffer.isBuffer(raw) ? raw : Buffer.from(raw), ...(args.length ? args : [8, 2026, 2026, RETRIEVED]));
const csv = (rows = ROWS) => HEADER + rows.join('\r\n');

// CP932 bytes generated from the same invented CSV as the UTF-8 tests.
const CP932 = Buffer.from('jZGWr4LMj2qT+oFFi3iT+oyOk/osjZGWr4LMj2qT+oFFi3iT+pa8j8wNCjIwMjYvOC8xLInLi/OLeJP6DQoyMDI2LzcvMSyJy4vzi3iT+g0KMjAyNi82LzEsicuL84t4k/oNCjIwMjYvNS8xLInLi/OLeJP6DQoyMDI2LzQvMSyJy4vzi3iT+g0KMjAyNi8zLzEsicuL84t4k/oNCjIwMjYvMi8xLInLi/OLeJP6DQoyMDI2LzEvMSyJy4vzi3iT+g==', 'base64');

test('UTF-8, UTF-8 BOM and CP932 convert identically, sorting the dates', () => {
  const base = fromCsv(csv());
  assert.deepEqual(base.entries[0], ['2026-01-01', '架空休日']);
  assert.deepEqual(base.entries.at(-1), ['2026-08-01', '架空休日']);
  assert.deepEqual(fromCsv('\uFEFF' + csv([...ROWS].reverse())), base);
  assert.deepEqual(fromCsv(CP932), base);
  assert.deepEqual(fromCsv(csv().replace('2026/1/1', '２０２６/１/１')), base);
  assert.equal(fromCsv(csv(), 8, 2026, 2026, '20261222').retrieved, RETRIEVED);
  assert.equal(fromCsv(csv(), 8, 2026, 2026, '2026-W52-2').retrieved, RETRIEVED);
  // Expected FNV-1a from the original converter, independent of encoding.
  assert.equal(base.checksum, 2660885197);
});

test('strict CSV syntax accepts quoted fields/escaped quotes and ignores blank lines', () => {
  const rows = [...ROWS];
  rows[0] = '"2026/1/1","  架空, ""休日""  "';
  const result = fromCsv(HEADER + '\r\n' + rows.join('\r\n\r\n') + '\r\n');
  assert.equal(result.entries[0][1], '架空, "休日"');
  assert.deepEqual(fromCsv(csv().replaceAll('\r\n', '\n')).entries, fromCsv(csv()).entries);
  assert.deepEqual(fromCsv(csv().replaceAll('\r\n', '\r')).entries, fromCsv(csv()).entries);
});

test('CP932 extensions, single-byte extensions, and multibyte trail bytes are preserved', () => {
  // Replace the first CP932 row, retaining the remaining seven and newline.
  const first = CP932.indexOf(10) + 1;
  const next = CP932.indexOf(10, first) + 1;
  const extended = Buffer.concat([CP932.subarray(0, first), Buffer.from('323032362f382f312c8740eee0ed95816080a0fdfeff', 'hex'), Buffer.from('\r\n'), CP932.subarray(next)]);
  assert.equal(fromCsv(extended).entries.at(-1)[1], '①髙﨑～\u0080\uF8F0\uF8F1\uF8F2\uF8F3');
  const delByte = Buffer.concat([CP932.subarray(0, first), Buffer.from('2026/8/1,'), Buffer.from([0x89, 0xcb, 0x7f, 0x8b, 0xf3]), Buffer.from('\r\n'), CP932.subarray(next)]);
  assert.equal(fromCsv(delByte).entries.at(-1)[1], '架\u007f空');
});

test('reject damaged CSV, invalid dates, names, encoding, and wrong coverage', () => {
  const tail = (row) => csv([...ROWS.slice(0, -1), row]);
  const first = CP932.indexOf(10) + 1;
  const next = CP932.indexOf(10, first) + 1;
  const invalidBytes = (...bytes) => Buffer.concat([CP932.subarray(0, first), Buffer.from('2026/8/1,'), Buffer.from(bytes), Buffer.from('\r\n'), CP932.subarray(next)]);
  for (const raw of [
    '誤ったヘッダー\n' + ROWS.join('\n'), csv(ROWS.slice(0, -1)), tail(ROWS[0]),
    tail('2026/2/30,架空'), tail('2026/8/1,'), tail('2026/13/1,架空'), tail('0000/8/1,架空'),
    tail('2025/8/1,架空'), tail('2026/8/1,   '), tail('2026/8/1,' + '長'.repeat(101)),
    tail('2026/8/1,"改\n行"'), tail('"2026/8/1\n",架空'), tail('2026/8/1,"途中'), tail('2026/8/1,"名称"余分'),
    tail('2026/8/1,名称,余分'), tail('2026/8/1,名\t称'), invalidBytes(0x81),
    invalidBytes(0x81, 0x30), invalidBytes(0x81, 0xad),
    invalidBytes(0x89, 0xcb, 0x1c, 0x8b, 0xf3), invalidBytes(0x89, 0xcb, 0x1a, 0x8b, 0xf3),
    Buffer.alloc(1024 * 1024 + 1),
    // Invalid UTF-8 with a UTF-8 header cannot be accepted via CP932 fallback.
    Buffer.concat([Buffer.from(csv()), Buffer.from([0xc0, 0xaf])]),
  ]) assert.throws(() => fromCsv(raw));
  assert.throws(() => fromCsv(csv(), 0, 2026, 2026, RETRIEVED));
  assert.throws(() => fromCsv(csv(), 8, 2025, 2026, RETRIEVED));
  assert.throws(() => fromCsv(csv(), 8, 2026, 2026, '2026-02-30'));
  const over = Array.from({ length: 31 }, (_, i) => `2026/1/${i + 1},架空休日`);
  assert.throws(() => fromCsv(csv(over), 31, 2026, 2026, RETRIEVED));
});

test('reconstructing bundled CSV yields byte-for-byte original output and checksum', () => {
  require('../assets/holidays/japan.js');
  const bundled = globalThis.TaskPaletteHolidayData;
  const reconstructed = HEADER + bundled.entries.map(([day, name]) => `${day.replaceAll('-', '/')},"${name.replaceAll('"', '""')}"`).join('\r\n');
  const result = fromCsv(reconstructed, bundled.count, bundled.first, bundled.last, bundled.retrieved);
  // Conversion day changes by design. Freeze it to the source snapshot solely for byte comparison.
  result.converted = bundled.converted;
  assert.deepEqual(result, bundled);
  assert.equal(format(result), fs.readFileSync(path.join(__dirname, '../assets/holidays/japan.js'), 'utf8'));
});

test('CLI keeps positional CSV and flags, produces same file, never overwrites on invalid input', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskpalette-holiday-'));
  try {
    const input = path.join(dir, 'syukujitsu.csv');
    const output = path.join(dir, 'japan.js');
    const script = path.join(__dirname, '../scripts/update-holidays.cjs');
    const args = [script, input, '--count', '8', '--first', '2026', '--last', '2026', '--retrieved', RETRIEVED, '--output', output];
    fs.writeFileSync(input, CP932);
    const success = spawnSync(process.execPath, args, { encoding: 'utf8' });
    assert.equal(success.status, 0, success.stderr);
    const expected = format(fromCsv(CP932));
    assert.equal(fs.readFileSync(output, 'utf8'), expected);
    fs.writeFileSync(input, 'broken');
    assert.notEqual(spawnSync(process.execPath, args).status, 0);
    assert.equal(fs.readFileSync(output, 'utf8'), expected);
    assert.notEqual(spawnSync(process.execPath, [script, input]).status, 0);
    assert.equal(spawnSync(process.execPath, [script, '--help']).status, 0);

    const defaultOutput = path.join(dir, 'assets/holidays/japan.js');
    fs.mkdirSync(path.dirname(defaultOutput), { recursive: true });
    fs.writeFileSync(input, CP932);
    const defaultRun = spawnSync(process.execPath, args.slice(0, -2), { cwd: dir, encoding: 'utf8' });
    assert.equal(defaultRun.status, 0, defaultRun.stderr);
    assert.equal(fs.readFileSync(defaultOutput, 'utf8'), expected);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
