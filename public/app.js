import { createChart } from './chart.js';
import { runBacktest } from './engine.js';
import { getPreset, parseCsv, presets } from './market-data.js';

const byId = (id) => document.getElementById(id);
const form = byId('backtest-form');
const market = byId('market');
const fileInput = byId('csv-input');
const errorMessage = byId('form-error');
const tradeRows = byId('trades');
const switches = [...document.querySelectorAll('[data-chart]')];
const quote = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantity = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 7 });
const percent = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const signedQuote = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeZone: 'UTC' });
const plurals = new Intl.PluralRules('ru-RU');
const tradeWord = { one: 'операция', few: 'операции', many: 'операций', other: 'операции' };
const candleWord = { one: 'дневная свеча', few: 'дневные свечи', many: 'дневных свечей', other: 'дневных свечей' };
const chart = createChart(byId('chart'), byId('chart-tooltip'), byId('chart-reading'));

let imported = null;
let chartMode = 'price';
let latest = null;

for (const preset of presets) {
  market.add(new Option(preset.label, preset.id));
}

function formattedDate(value) {
  return date.format(new Date(value + 'T00:00:00Z'));
}

function indicateChange(element, value) {
  element.classList.toggle('positive', value > 0);
  element.classList.toggle('negative', value < 0);
}

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = !message;
}

function renderTrades(result) {
  byId('position').textContent = result.position
    ? 'Открытая позиция с ' + formattedDate(result.position.date) + ' · объём ' + quantity.format(result.position.quantity)
    : 'Открытых позиций нет';

  const count = result.trades.length;
  byId('trade-count').textContent = count + ' ' + tradeWord[plurals.select(count)];
  if (!count) {
    const empty = document.createElement('td');
    empty.colSpan = 6;
    empty.className = 'empty-trades';
    empty.textContent = 'За этот период стратегия не открыла ни одной сделки.';
    const row = document.createElement('tr');
    row.append(empty);
    tradeRows.replaceChildren(row);
    return;
  }

  const rows = document.createDocumentFragment();
  for (const trade of result.trades.toReversed()) {
    const row = document.createElement('tr');
    row.insertCell().textContent = formattedDate(trade.date);
    const side = document.createElement('span');
    side.className = 'trade-side ' + trade.side;
    side.textContent = trade.side === 'buy' ? 'Покупка' : 'Продажа';
    row.insertCell().append(side);
    row.insertCell().textContent = trade.price < 1 ? quantity.format(trade.price) : quote.format(trade.price);
    row.insertCell().textContent = quantity.format(trade.quantity);
    row.insertCell().textContent = quote.format(trade.fee);
    const pnl = row.insertCell();
    pnl.textContent = trade.pnl === null ? '—' : signedQuote.format(trade.pnl);
    if (trade.pnl !== null) indicateChange(pnl, trade.pnl);
    rows.append(row);
  }
  tradeRows.replaceChildren(rows);
}

function renderChart() {
  if (!latest) return;

  for (const button of switches) {
    button.setAttribute('aria-pressed', String(button.dataset.chart === chartMode));
  }
  byId('price-legend').hidden = chartMode !== 'price';
  byId('equity-legend').hidden = chartMode !== 'equity';
  chart.show(latest.candles, latest.result, chartMode);
}

function renderResults({ label, synthetic, candles }, settings, result) {
  const firstDate = formattedDate(candles[0].date);
  const lastDate = formattedDate(candles.at(-1).date);
  const count = candles.length;
  byId('date-range').textContent = firstDate === lastDate ? firstDate : firstDate + ' – ' + lastDate;
  byId('market-title').textContent = label;
  byId('market-description').textContent =
    count + ' ' + candleWord[plurals.select(count)] + ' · ' + (synthetic ? 'Синтетические данные' : 'Импорт CSV');
  byId('final-balance').textContent = quote.format(result.finalBalance);
  byId('initial-balance').textContent = 'Старт: ' + quote.format(result.initialBalance);
  byId('return-percent').textContent = percent.format(result.returnPercent) + '%';
  const profit = result.finalBalance - result.initialBalance;
  byId('profit').textContent = signedQuote.format(profit) + ' USDT';
  indicateChange(byId('return-percent'), result.returnPercent);
  indicateChange(byId('profit'), profit);
  byId('drawdown').textContent = quote.format(result.maxDrawdown) + '%';
  byId('closed-trades').textContent = result.closedTrades;
  byId('win-rate').textContent =
    result.closedTrades ? quote.format(result.winRate) + '% прибыльных' : 'Доля прибыльных: —';
  byId('fast-legend').textContent = 'SMA ' + settings.fastPeriod;
  byId('slow-legend').textContent = 'SMA ' + settings.slowPeriod;
  byId('run-status').textContent = 'Тест выполнен. Итоговый баланс: ' + quote.format(result.finalBalance) + ' USDT.';
  renderTrades(result);
  latest = { candles, result };
  renderChart();
}

function run() {
  showError('');
  const settings = {
    initialBalance: byId('balance').valueAsNumber,
    fastPeriod: byId('fast').valueAsNumber,
    slowPeriod: byId('slow').valueAsNumber,
    feePercent: byId('fee').valueAsNumber,
  };
  const source = market.value === 'csv'
    ? imported
    : { label: market.selectedOptions[0].textContent, candles: getPreset(market.value), synthetic: true };

  try {
    const result = runBacktest(source.candles, settings);
    renderResults(source, settings, result);
  } catch (error) {
    byId('run-status').textContent = '';
    showError(error.message + (latest ? ' Показаны результаты предыдущего запуска.' : ''));
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  run();
});
market.addEventListener('change', run);
byId('import-button').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;

  try {
    if (file.size > 1_048_576) throw new Error('Размер CSV-файла должен быть не больше 1 МБ.');
    const candles = parseCsv(await file.text());
    if (candles.length < 2) throw new Error('В CSV-файле должно быть хотя бы две дневные свечи.');
    imported = { label: file.name, candles, synthetic: false };
    let option = market.querySelector('option[value="csv"]');
    if (!option) {
      option = new Option('Загруженный CSV', 'csv');
      market.add(option);
    }
    market.value = 'csv';
    run();
  } catch (error) {
    showError(error.message);
  } finally {
    fileInput.value = '';
  }
});

for (const button of switches) {
  button.addEventListener('click', () => {
    chartMode = button.dataset.chart;
    renderChart();
  });
}

run();
