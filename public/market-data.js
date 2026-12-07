const datasets = [
  { id: 'btc', label: 'BTC/USDT', name: 'Bitcoin', basePrice: 62_800, seed: 103, phase: 0.1 },
  { id: 'eth', label: 'ETH/USDT', name: 'Ethereum', basePrice: 2_280, seed: 207, phase: 1.4 },
  { id: 'sol', label: 'SOL/USDT', name: 'Solana', basePrice: 138, seed: 311, phase: 2.8 },
];

export const presets = datasets.map(({ id, label, name }) => ({ id, label, name }));

const startDate = Date.UTC(2025, 0, 1);
const dayInMilliseconds = 86_400_000;
const requiredColumns = ['date', 'open', 'close'];
const csvFormats = [
  { separator: ',', pattern: /(?:[ \t]*"((?:[^"]|"")*)"[ \t]*|([^",]*))(,|$)/gy },
  { separator: ';', pattern: /(?:[ \t]*"((?:[^"]|"")*)"[ \t]*|([^";]*))(;|$)/gy },
];

export function getPreset(id) {
  const dataset = datasets.find((item) => item.id === id);
  if (!dataset) throw new RangeError('Торговая пара не найдена.');

  let state = dataset.seed;
  const randomOffset = () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 4_294_967_296 - 0.5;
  };

  // Synthetic daily prices with a repeatable trend, cycles, and daily variation.
  let previousClose = dataset.basePrice;
  return Array.from({ length: 120 }, (_, day) => {
    const trend = 1 + day * 0.0019;
    const cycle = 0.069 * Math.sin(day * 0.16 + dataset.phase);
    const shortCycle = 0.029 * Math.sin(day * 0.37 + dataset.phase * 1.5);
    const close = roundPrice(dataset.basePrice * (trend + cycle + shortCycle + randomOffset() * 0.033));
    const open = roundPrice(previousClose * (1 + randomOffset() * 0.014));
    previousClose = close;
    return { date: new Date(startDate + day * dayInMilliseconds).toISOString().slice(0, 10), open, close };
  });
}

function roundPrice(price) {
  return Math.round(price * 100) / 100;
}

function splitRow(line, pattern) {
  pattern.lastIndex = 0;
  const cells = [];
  while (true) {
    const match = pattern.exec(line);
    if (!match) return null;
    const [, quoted, raw, delimiter] = match;
    cells.push((quoted?.replaceAll('""', '"') ?? raw).trim());
    if (!delimiter) return cells;
  }
}

function getCsvHeader(line) {
  for (const { separator, pattern } of csvFormats) {
    const columns = splitRow(line, pattern)?.map((cell) => cell.toLowerCase());
    if (columns && requiredColumns.every((column) => columns.includes(column))) {
      if (new Set(columns).size !== columns.length) throw new Error('В заголовке CSV есть повторяющиеся столбцы.');
      return { separator, pattern, columns };
    }
  }
  throw new Error('В первой строке CSV нужны столбцы date, open и close. Разделитель — запятая или точка с запятой.');
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function readPrice(value, separator, column, lineNumber) {
  const normalized = separator === ';' ? value.replace(',', '.') : value;
  const price = /^(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized) ? Number(normalized) : NaN;
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`Строка ${lineNumber}. В столбце ${column} нужна положительная цена.`);
  }
  return price;
}

// Rows may arrive in any order. Decimal commas are accepted with semicolon-separated fields.
export function parseCsv(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('CSV-файл пуст.');

  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const headerIndex = lines.findIndex((line) => line.trim());
  const { columns, separator, pattern } = getCsvHeader(lines[headerIndex]);
  const [dateIndex, openIndex, closeIndex] = requiredColumns.map((column) => columns.indexOf(column));
  const dates = new Set();
  const candles = [];

  for (let index = headerIndex + 1; index < lines.length; index += 1) {
    if (!lines[index].trim()) continue;

    const lineNumber = index + 1;
    const cells = splitRow(lines[index], pattern);
    if (!cells || cells.length !== columns.length) {
      throw new Error(`Строка ${lineNumber}. Проверьте разделители и количество столбцов.`);
    }

    const date = cells[dateIndex];
    if (!isValidDate(date)) throw new Error(`Строка ${lineNumber}. Укажите существующую дату в формате ГГГГ-ММ-ДД.`);
    if (dates.has(date)) throw new Error(`Строка ${lineNumber}. Дата ${date} повторяется.`);

    const open = readPrice(cells[openIndex], separator, 'open', lineNumber);
    const close = readPrice(cells[closeIndex], separator, 'close', lineNumber);
    dates.add(date);
    candles.push({ date, open, close });
  }

  if (!candles.length) throw new Error('В CSV-файле нет строк с ценами.');
  return candles.sort((left, right) => left.date.localeCompare(right.date));
}
