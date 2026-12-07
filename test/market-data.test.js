import assert from 'node:assert/strict';
import test from 'node:test';
import { getPreset, parseCsv, presets } from '../public/market-data.js';

test('presets provide independent, repeatable sequences of positive daily prices', () => {
  assert.deepEqual(presets.map(({ id }) => id), ['btc', 'eth', 'sol']);
  for (const { id } of presets) {
    const candles = getPreset(id);
    assert.equal(candles.length, 120);
    assert.deepEqual(candles, getPreset(id));
    assert.notEqual(candles[0], getPreset(id)[0]);
    assert.ok(candles.every(({ date, open, close }, index) => {
      return open > 0 && close > 0 && (index === 0 || date > candles[index - 1].date);
    }));
  }
  assert.notDeepEqual(getPreset('btc'), getPreset('eth'));
  assert.throws(() => getPreset('unknown'), /пара не найдена/i);
});

test('CSV supports BOM, CRLF, quoted fields, extra columns, and chronological sorting', () => {
  const csv = '\uFEFF"date",OPEN,high,low,close,"note;tag"\r\n'
    + '2025-01-02,12,16,10,14,"day 2, test ""value"""\r\n'
    + '\r\n2025-01-01,10,11,8,9,\r\n';
  assert.deepEqual(parseCsv(csv), [
    { date: '2025-01-01', open: 10, close: 9 },
    { date: '2025-01-02', open: 12, close: 14 },
  ]);
});

test('semicolon CSV accepts decimal commas and rearranged columns', () => {
  assert.deepEqual(parseCsv('close; date ;open\n12,34;2024-02-29;"10,75"'), [
    { date: '2024-02-29', open: 10.75, close: 12.34 },
  ]);
});

test('CSV rejects missing prices, broken quoting, nonpositive prices, rollover dates, and duplicates', () => {
  assert.throws(() => parseCsv('date,open\n2025-01-01,1'), /столбцы date, open и close/);
  assert.throws(() => parseCsv('date,open,close\n'), /нет строк с ценами/);
  assert.throws(() => parseCsv('date,open,close\n2025-01-01,1'), /Строка 2.*количество/);
  assert.throws(() => parseCsv('date,open,close\n2025-01-01,"1,2'), /Строка 2.*разделители/);
  assert.throws(() => parseCsv('date,open,close\n2025-01-01,1,0'), /Строка 2.*close.*положительная/);
  assert.throws(() => parseCsv('date,open,close\n2025-01-01,0x10,1'), /Строка 2.*open.*положительная/);
  assert.throws(() => parseCsv('date,open,close\n2025-02-29,1,1'), /Строка 2.*ГГГГ-ММ-ДД/);
  assert.throws(() => parseCsv('date,open,close\n2025-01-01,1,1\n2025-01-01,2,2'), /Строка 3.*повторяется/);
});
