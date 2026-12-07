import assert from 'node:assert/strict';
import test from 'node:test';
import { runBacktest } from '../public/engine.js';

const settings = { initialBalance: 1010, fastPeriod: 1, slowPeriod: 2, feePercent: 1 };
const candles = [
  [10, 10],
  [9, 9],
  [12, 12],
  [10, 13],
  [8, 8],
  [15, 7],
].map(([open, close], index) => ({ date: `2025-01-0${index + 1}`, open, close }));

test('fills crossover signals at the next open and applies fees on both sides', () => {
  const result = runBacktest(candles, settings);

  assert.deepEqual(result.fast, [10, 9, 12, 13, 8, 7]);
  assert.deepEqual(result.slow, [null, 9.5, 10.5, 12.5, 10.5, 7.5]);
  assert.deepEqual(result.trades, [
    { date: '2025-01-04', index: 3, side: 'buy', price: 10, quantity: 100, fee: 10, pnl: null },
    { date: '2025-01-06', index: 5, side: 'sell', price: 15, quantity: 100, fee: 15, pnl: 475 },
  ]);
  assert.deepEqual(result.equity, [1010, 1010, 1010, 1300, 800, 1485]);
  assert.equal(result.finalBalance, 1485);
  assert.ok(Math.abs(result.returnPercent - (475 / 1010) * 100) < 1e-10);
  assert.ok(Math.abs(result.maxDrawdown - (500 / 1300) * 100) < 1e-10);
  assert.equal(result.closedTrades, 1);
  assert.equal(result.winRate, 100);
  assert.equal(result.position, null);
});

test('values an open position at the last close and leaves the final signal pending', () => {
  const result = runBacktest(candles.slice(0, 5), settings);

  assert.deepEqual(result.position, { date: '2025-01-04', quantity: 100, entryPrice: 10 });
  assert.equal(result.trades.length, 1);
  assert.equal(result.finalBalance, 800);
  assert.equal(result.closedTrades, 0);
  assert.equal(result.winRate, 0);
});

test('an entry signal on the last candle does not execute', () => {
  const result = runBacktest(candles.slice(0, 3), settings);

  assert.deepEqual(result.trades, []);
  assert.equal(result.finalBalance, settings.initialBalance);
  assert.equal(result.maxDrawdown, 0);
});

test('a fast average already above the slow average at startup needs a fresh crossover', () => {
  const climbingCandles = candles.map((candle, index) => ({ ...candle, close: 1 + index }));
  assert.deepEqual(runBacktest(climbingCandles, settings).trades, []);
});

test('decimal rounding on a flat price does not create a crossover', () => {
  const closes = [101.1, 100.1, 99.1, 99.1, 99.1, 99.1];
  const flatCandles = candles.map((candle, index) => ({ ...candle, close: closes[index] }));
  assert.deepEqual(runBacktest(flatCandles, { ...settings, slowPeriod: 3 }).trades, []);
});

test('validates parameters and rejects invalid or duplicate candles', () => {
  assert.throws(() => runBacktest(candles, { ...settings, fastPeriod: 2 }), /целыми числами/);
  assert.throws(() => runBacktest(candles, { ...settings, slowPeriod: 7 }), /число свечей/);
  assert.throws(() => runBacktest(candles, { ...settings, feePercent: -1 }), /комиссию/);
  assert.throws(() => runBacktest([{ ...candles[0], date: '2025-02-31' }, ...candles], settings), /дату/);
  assert.throws(() => runBacktest([candles[0], candles[0]], settings), /не повторяться/);
});
