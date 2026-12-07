const colors = {
  main: '#5f49da',
  fast: '#197bad',
  slow: '#b6710c',
  buy: '#0e8d68',
  sell: '#d85660',
  grid: '#ececf5',
  ticks: '#686d86',
};
const axisNumber = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumSignificantDigits: 3 });
const tooltipNumber = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 7 });
const axisDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const tooltipDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const day = (value) => new Date(value + 'T00:00:00Z');

function getBounds(series, marks) {
  let minimum = Infinity;
  let maximum = -Infinity;
  for (const values of series) {
    for (const value of values) {
      if (value === null) continue;
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
    }
  }
  for (const mark of marks) {
    minimum = Math.min(minimum, mark.price);
    maximum = Math.max(maximum, mark.price);
  }

  const padding = (maximum - minimum) * 0.08 || maximum * 0.035 || Number.MIN_VALUE;
  return { low: Math.max(0, minimum - padding), high: Math.min(Number.MAX_VALUE, maximum + padding) };
}

function axisLabel(value) {
  return value !== 0 && (value < 0.01 || value > 1e15) ? value.toExponential(1) : axisNumber.format(value);
}

export function createChart(canvas, tooltip, readout) {
  const ctx = canvas.getContext('2d');
  const tooltipDateElement = tooltip.querySelector('span');
  const tooltipValueElement = tooltip.querySelector('strong');
  let view = null;
  let activeIndex = null;
  let coords = null;

  function select(index, announce = false) {
    if (activeIndex !== index) {
      activeIndex = index;
      draw();
    }
    if (announce) readout.textContent = tooltipDateElement.textContent + '. ' + tooltipValueElement.textContent;
  }

  function draw() {
    if (!view || !ctx) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;

    const pixelRatio = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * pixelRatio);
    const pixelHeight = Math.round(height * pixelRatio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const innerLeft = 4;
    const innerRight = width - 63;
    const innerTop = 13;
    const innerBottom = height - 31;
    const lastIndex = view.candles.length - 1;
    const range = view.high - view.low;
    const x = (index) => innerLeft + (index / lastIndex) * (innerRight - innerLeft);
    const y = (value) => innerBottom - ((value - view.low) / range) * (innerBottom - innerTop);
    coords = { innerLeft, innerRight };

    ctx.font = '11px "Segoe UI", Arial, sans-serif';
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors.grid;
    ctx.fillStyle = colors.ticks;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (let tick = 0; tick <= 4; tick += 1) {
      const value = view.low + range * (tick / 4);
      const row = y(value);
      ctx.beginPath();
      ctx.moveTo(innerLeft, row);
      ctx.lineTo(innerRight, row);
      ctx.stroke();
      ctx.fillText(axisLabel(value), innerRight + 8, row);
    }

    const tickCount = Math.min(view.candles.length, Math.max(3, Math.min(7, Math.floor(width / 105))));
    for (let tick = 0; tick < tickCount; tick += 1) {
      const index = Math.round(tick * lastIndex / (tickCount - 1));
      ctx.textAlign = tick === 0 ? 'left' : tick === tickCount - 1 ? 'right' : 'center';
      ctx.fillText(axisDate.format(day(view.candles[index].date)), x(index), height - 12);
    }

    function trace(values) {
      const firstPoint = values.findIndex((value) => value !== null);
      if (firstPoint === -1) return false;
      ctx.beginPath();
      ctx.moveTo(x(firstPoint), y(values[firstPoint]));
      for (let index = firstPoint + 1; index < values.length; index += 1) {
        ctx.lineTo(x(index), y(values[index]));
      }
      return true;
    }

    trace(view.main);
    ctx.lineTo(innerRight, innerBottom);
    ctx.lineTo(innerLeft, innerBottom);
    ctx.closePath();
    const area = ctx.createLinearGradient(0, innerTop, 0, innerBottom);
    area.addColorStop(0, '#6350dd30');
    area.addColorStop(1, '#6350dd03');
    ctx.fillStyle = area;
    ctx.fill();

    ctx.lineJoin = 'round';
    for (const { values, color, weight } of view.lines) {
      if (!trace(values)) continue;
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.stroke();
    }

    for (const mark of view.marks) {
      const left = x(mark.index);
      const top = y(mark.price);
      const buy = mark.side === 'buy';
      const direction = buy ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(left, top - 5 * direction);
      ctx.lineTo(left - 5, top + 4 * direction);
      ctx.lineTo(left + 5, top + 4 * direction);
      ctx.closePath();
      ctx.fillStyle = buy ? colors.buy : colors.sell;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
    }

    if (activeIndex === null) {
      tooltip.hidden = true;
      return;
    }

    const pointX = x(activeIndex);
    const pointY = y(view.main[activeIndex]);
    ctx.strokeStyle = '#a6a2c2';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(pointX, innerTop);
    ctx.lineTo(pointX, innerBottom);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = colors.main;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pointX, pointY, 4.5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();

    tooltipDateElement.textContent = tooltipDate.format(day(view.candles[activeIndex].date));
    tooltipValueElement.textContent = tooltipNumber.format(view.main[activeIndex]) + ' USDT';
    tooltip.hidden = false;
    const left = pointX + tooltip.offsetWidth + 18 <= width ? pointX + 10 : pointX - tooltip.offsetWidth - 10;
    tooltip.style.left = Math.max(0, left) + 'px';
    tooltip.style.top = Math.max(0, Math.min(innerBottom - tooltip.offsetHeight, pointY - 38)) + 'px';
  }

  canvas.addEventListener('pointermove', (event) => {
    if (!coords) return;
    const ratio = (event.offsetX - coords.innerLeft) / (coords.innerRight - coords.innerLeft);
    const index = ratio >= 0 && ratio <= 1 ? Math.round(ratio * (view.candles.length - 1)) : null;
    select(index);
  });
  canvas.addEventListener('pointerleave', () => select(null));
  canvas.addEventListener('focus', () => {
    if (view) select(activeIndex ?? 0, true);
  });
  canvas.addEventListener('blur', () => {
    select(null);
    readout.textContent = '';
  });
  canvas.addEventListener('keydown', (event) => {
    if (!view) return;
    const last = view.candles.length - 1;
    const current = activeIndex ?? 0;
    const selections = { ArrowLeft: Math.max(0, current - 1), ArrowRight: Math.min(last, current + 1), Home: 0, End: last };
    if (!Object.hasOwn(selections, event.key)) return;
    event.preventDefault();
    select(selections[event.key], true);
  });
  new ResizeObserver(draw).observe(canvas);

  return {
    show(candles, result, mode) {
      const price = mode === 'price';
      const main = price ? candles.map((candle) => candle.close) : result.equity;
      const marks = price ? result.trades : [];
      const lines = [{ values: main, color: colors.main, weight: 2.2 }];
      if (price) {
        lines.unshift(
          { values: result.slow, color: colors.slow, weight: 1.65 },
          { values: result.fast, color: colors.fast, weight: 1.65 },
        );
      }
      view = { candles, main, marks, lines, ...getBounds(lines.map((line) => line.values), marks) };
      activeIndex = null;
      canvas.setAttribute('aria-label', price ? 'Цена закрытия, скользящие средние и сделки' : 'Баланс в USDT по датам');
      draw();
    },
  };
}
