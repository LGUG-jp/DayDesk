'use strict';

// Convert an independently obtained Cabinet Office CSV; never fetch at runtime.
const fs = require('node:fs');
const { parseArgs } = require('node:util');
const { TextDecoder } = require('node:util');

function decode(raw) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch {
    // Node's ICU Shift_JIS uses the CP932 double-byte table, but excludes
    // several Windows single-byte extensions. Recognize those only when
    // encountered outside a double-byte character; never replace bad bytes.
    const decoder = new TextDecoder('shift_jis', { fatal: true });
    const extensions = new Map([[0x1a, '\u001a'], [0x1c, '\u001c'], [0x7f, '\u007f'], [0x80, '\u0080'], [0xa0, '\uF8F0'], [0xfd, '\uF8F1'], [0xfe, '\uF8F2'], [0xff, '\uF8F3']]);
    let start = 0;
    const parts = [];
    for (let i = 0; i < raw.length; i++) {
      const byte = raw[i];
      if ((byte >= 0x81 && byte <= 0x9f) || (byte >= 0xe0 && byte <= 0xfc)) {
        i++; // ICU validates the pair, including a dangling or invalid trail.
      } else if (extensions.has(byte)) {
        parts.push(decoder.decode(raw.subarray(start, i)), extensions.get(byte));
        start = i + 1;
      }
    }
    parts.push(decoder.decode(raw.subarray(start)));
    return parts.join('');
  }
}

// Match the previous strict csv.reader dialect: comma-separated, double-quoted
// fields, doubled quotes inside a quoted field, CRLF/LF/CR record endings.
// The quoted field must end at a separator, record ending or EOF.
function* records(text) {
  let row = [], field = '', state = 'start';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (state === 'quoted') {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else state = 'closed';
      } else field += c;
      continue;
    }
    if (c === ',') {
      row.push(field);
      field = '';
      state = 'start';
    } else if (c === '\r' || c === '\n') {
      if (state !== 'start' || row.length) row.push(field);
      yield row;
      row = [];
      field = '';
      state = 'start';
      if (c === '\r' && text[i + 1] === '\n') i++;
    } else if (state === 'closed') throw Error('CSVの引用符が不正です');
    else if (state === 'start' && c === '"') state = 'quoted';
    else {
      field += c;
      state = 'plain';
    }
  }
  if (state === 'quoted') throw Error('CSVの引用符が閉じていません');
  if (state !== 'start' || row.length) {
    row.push(field);
    yield row;
  }
}

function isoDay(year, month, day) {
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31)
    throw Error('日付が不正です');
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day)
    throw Error('日付が不正です');
  return d.toISOString().slice(0, 10);
}

// Python date.fromisoformat also accepts compact calendar dates and ISO week
// dates; keep these CLI input forms and always emit the same calendar ISO date.
function retrievedDate(value) {
  const calendar = /^(\d{4})-(\d{2})-(\d{2})(?![\s\S])/.exec(value) || /^(\d{4})(\d{2})(\d{2})(?![\s\S])/.exec(value);
  if (calendar) return isoDay(...calendar.slice(1).map(Number));
  const week = /^(\d{4})-W(\d{2})(?:-(\d))?(?![\s\S])/.exec(value) || /^(\d{4})W(\d{2})(\d)?(?![\s\S])/.exec(value);
  if (!week) throw Error('取得日が不正です');
  const [, yy, ww, dw = '1'] = week;
  const year = Number(yy), n = Number(ww), weekday = Number(dw);
  if (n < 1 || n > 53 || weekday < 1 || weekday > 7) throw Error('取得日が不正です');
  const fourth = new Date(isoDay(year, 1, 4) + 'T00:00:00Z');
  const monday = new Date(fourth);
  monday.setUTCDate(4 - ((fourth.getUTCDay() + 6) % 7));
  const result = new Date(monday);
  result.setUTCDate(monday.getUTCDate() + (n - 1) * 7 + weekday - 1);
  const thursday = new Date(result);
  thursday.setUTCDate(result.getUTCDate() + 4 - weekday);
  if (thursday.getUTCFullYear() !== year) throw Error('取得日が不正です');
  return isoDay(result.getUTCFullYear(), result.getUTCMonth() + 1, result.getUTCDate());
}

const decimal = /^\p{Decimal_Number}$/u;
function intDigits(value) {
  let out = '';
  for (const c of value) {
    const cp = c.codePointAt(0);
    let zero = cp;
    // Decimal runs can include adjacent groups of ten (e.g. math digits).
    while (zero > 0 && decimal.test(String.fromCodePoint(zero - 1))) zero--;
    out += (cp - zero) % 10;
  }
  return Number(out);
}

function convert(raw, count, first, last, retrieved) {
  if (raw.length > 1024 * 1024) throw Error('CSVが大きすぎます');
  const lines = records(decode(raw));
  const header = lines.next().value;
  if (!header || header.length !== 2 || header[0] !== '国民の祝日・休日月日' || header[1] !== '国民の祝日・休日名称')
    throw Error('見出しが不正です');
  const days = new Map(), years = new Map();
  // Match Python str.strip's Unicode whitespace (excluding BOM).
  const trim = (value) => value.replace(/^[\p{White_Space}\x1c-\x1f]+|[\p{White_Space}\x1c-\x1f]+$/gu, '');
  for (const row of lines) {
    if (!row.length) continue;
    if (row.length !== 2 || !/^\p{Decimal_Number}{4}\/\p{Decimal_Number}{1,2}\/\p{Decimal_Number}{1,2}(?![\s\S])/u.test(row[0]))
      throw Error('行が不正です');
    const day = isoDay(...row[0].split('/').map(intDigits));
    const name = trim(row[1]);
    if (days.has(day) || !name || [...row[1]].length > 100 || /[\x00-\x1f]/.test(row[1]))
      throw Error('日付が重複または名称が不正です');
    days.set(day, name);
    const year = Number(day.slice(0, 4));
    years.set(year, (years.get(year) || 0) + 1);
  }
  if (!Number.isInteger(count) || count < 1 || count > 5000 || days.size !== count ||
      !Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last > 9999 ||
      last < first || years.size !== last - first + 1 ||
      [...years].some(([year, n]) => year < first || year > last || n < 8 || n > 30))
    throw Error('件数または収録年が一致しません');
  const entries = [...days].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  // Non-security checksum to catch accidental edits to the shipped file.
  let checksum = 2166136261;
  for (const [day, name] of entries)
    for (const byte of Buffer.from(day + '=' + name + '\n', 'utf8'))
      checksum = Math.imul(checksum ^ byte, 16777619) >>> 0;
  const now = new Date();
  return {
    first, last, count, retrieved: retrievedDate(retrieved),
    converted: isoDay(now.getFullYear(), now.getMonth() + 1, now.getDate()),
    checksum, entries,
  };
}

function format(data) {
  return '// 内閣府の公式CSVから生成。出典・再生成手順: docs/holidays.md\n' +
    'globalThis.TaskPaletteHolidayData=' + JSON.stringify(data) + ';\n';
}

function cli(args) {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true,
    options: {
      count: { type: 'string' }, first: { type: 'string' }, last: { type: 'string' },
      retrieved: { type: 'string' },
      output: { type: 'string', default: 'assets/holidays/japan.js' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log('Usage: node scripts/update-holidays.cjs CSV --count N --first YYYY --last YYYY --retrieved YYYY-MM-DD [--output PATH]');
    return;
  }
  if (positionals.length !== 1 || typeof values.retrieved !== 'string' ||
      ['count', 'first', 'last'].some((key) => !/^[+-]?\d+$/.test(values[key] ?? '')))
    throw Error('CSV、件数、開始年、終了年、取得日を指定してください');
  const data = convert(fs.readFileSync(positionals[0]), Number(values.count), Number(values.first), Number(values.last), values.retrieved);
  fs.writeFileSync(values.output, format(data), 'utf8');
}

module.exports = { convert, format };
if (require.main === module) {
  try { cli(process.argv.slice(2)); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
