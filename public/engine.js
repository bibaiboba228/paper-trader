function validateSettings(candles, { initialBalance, fastPeriod, slowPeriod, feePercent }) {
  if (!Array.isArray(candles) || candles.length === 0) {
    throw new Error('Для запуска нужны свечи с ценами открытия и закрытия.');
  }
  if (!Number.isFinite(initialBalance) || initialBalance <= 0) {
    throw new Error('Стартовый баланс должен быть больше нуля.');
  }
  if (!Number.isInteger(fastPeriod) || !Number.isInteger(slowPeriod) ||
      fastPeriod < 1 || fastPeriod >= slowPeriod) {
    throw new Error('Периоды SMA должны быть целыми числами, а быстрый период — короче медленного.');
  }
  if (slowPeriod > candles.length) {
    throw new Error(`Медленный период не может превышать число свечей (${candles.length}).`);
  }
  if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 5) {
    throw new Error('Укажите комиссию от 0 до 5%.');
  }
}

function validateCandles(candles) {
  let previousDate = '';

  for (const [index, candle] of candles.entries()) {
    const { date, open, close } = candle ?? {};
    const parsedDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T00:00:00Z`)
      : null;

    if (!parsedDate || Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== date ||
        !Number.isFinite(open) || open <= 0 || !Number.isFinite(close) || close <= 0) {
      throw new Error(`Проверьте дату и положительные цены свечи №${index + 1}.`);
    }
    if (date <= previousDate) {
      throw new Error('Даты свечей должны идти по возрастанию и не повторяться.');
    }
    previousDate = date;
  }
}

function movingAverage(candles, period) {
  let sum = 0;

  return candles.map(({ close }, index) => {
    if (index >= period) {
      sum -= candles[index - period].close;
    }
    sum += close;
    if (!Number.isFinite(sum)) {
      throw new Error('Цены слишком велики для расчёта скользящей средней.');
    }
    return index >= period - 1 ? sum / period : null;
  });
}

function averageDifference(fast, slow) {
  const difference = fast - slow;
  const roundingError = 8 * Number.EPSILON * Math.max(fast, slow);
  return Math.abs(difference) <= roundingError ? 0 : difference;
}

export function runBacktest(candles, settings = {}) {
  validateSettings(candles, settings);
  validateCandles(candles);

  const { initialBalance, fastPeriod, slowPeriod, feePercent } = settings;
  const feeRate = feePercent / 100;
  const fast = movingAverage(candles, fastPeriod);
  const slow = movingAverage(candles, slowPeriod);
  const trades = [];
  const equity = [];
  let cash = initialBalance;
  let entryBalance = 0;
  let position = null;
  let nextOrder = null;
  let peak = initialBalance;
  let maxDrawdown = 0;
  let closedTrades = 0;
  let wins = 0;

  for (const [index, { date, open, close }] of candles.entries()) {
    // Prices at the opening are available only after the previous close generated a signal.
    if (nextOrder === 'buy') {
      const cost = cash / (1 + feeRate);
      const quantity = cost / open;
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new Error('При этих ценах и балансе невозможно рассчитать размер позиции.');
      }
      trades.push({ date, index, side: 'buy', price: open, quantity, fee: cost * feeRate, pnl: null });
      position = { date, quantity, entryPrice: open };
      entryBalance = cash;
      cash = 0;
    } else if (nextOrder === 'sell') {
      const { quantity } = position;
      const gross = quantity * open;
      const fee = gross * feeRate;
      cash = gross - fee;
      const pnl = cash - entryBalance;
      trades.push({ date, index, side: 'sell', price: open, quantity, fee, pnl });
      position = null;
      closedTrades += 1;
      if (pnl > 0) {
        wins += 1;
      }
    }
    nextOrder = null;

    const value = cash + (position ? position.quantity * close : 0);
    if (!Number.isFinite(value)) {
      throw new Error('Баланс вышел за пределы числового диапазона.');
    }
    equity.push(value);
    peak = Math.max(peak, value);
    maxDrawdown = Math.max(maxDrawdown, 100 * ((peak - value) / peak));

    if (index < slowPeriod) {
      continue;
    }
    const previousDifference = averageDifference(fast[index - 1], slow[index - 1]);
    const difference = averageDifference(fast[index], slow[index]);
    if (!position && previousDifference <= 0 && difference > 0) {
      nextOrder = 'buy';
    } else if (position && previousDifference >= 0 && difference < 0) {
      nextOrder = 'sell';
    }
  }

  const finalBalance = equity.at(-1);
  const returnPercent = (finalBalance / initialBalance - 1) * 100;
  if (!Number.isFinite(returnPercent)) {
    throw new Error('Доходность вышла за пределы числового диапазона.');
  }

  return {
    initialBalance,
    finalBalance,
    returnPercent,
    maxDrawdown,
    closedTrades,
    winRate: closedTrades ? (wins / closedTrades) * 100 : 0,
    fast,
    slow,
    equity,
    trades,
    position,
  };
}
