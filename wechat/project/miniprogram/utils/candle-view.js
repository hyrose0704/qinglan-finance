const { bars, firstPrevious, aggregateCandles, describeCandle, averageClose } = require("./shared.js");

const weeks = [];
for (let start = 0; start < bars.length; start += 5) {
  weeks.push(aggregateCandles(bars.slice(start, start + 5)));
}

const cents = price => Math.round(price * 100);
const price = value => value.toFixed(2);
const signed = value => (value > 0 ? "+" : "") + price(value);
const tone = delta => delta > 0 ? "up" : delta < 0 ? "down" : "neutral";

function shape(bar, floor, ceiling) {
  const scale = 100 / (ceiling - floor);
  return {
    tone: tone(bar.close - bar.open),
    top: (ceiling - bar.high) * scale,
    height: (bar.high - bar.low) * scale,
    bodyTop: (ceiling - Math.max(bar.open, bar.close)) * scale,
    bodyHeight: Math.abs(bar.open - bar.close) * scale,
  };
}

// Changes affect only the selected example. Each new selection uses the original series.
function candleView(weekly, index, editedCents) {
  const series = weekly ? weeks : bars;
  const original = series[index];
  const previous = index ? series[index - 1].close : firstPrevious;
  const low = cents(original.low), high = cents(original.high);
  const close = Number.isInteger(editedCents)
    ? Math.min(high, Math.max(low, editedCents)) / 100 : original.close;
  const selected = { ...original, close };
  const summary = describeCandle(selected, previous);
  const period = weekly ? "周" : "日";
  const label = i => "第 " + (i + 1) + " " + period;
  const floor = Math.min(...series.map(item => item.low)) - 0.05;
  const ceiling = Math.max(...series.map(item => item.high)) + 0.05;
  const maxVolume = Math.max(...series.map(item => item.volume));
  const visible = series.map((item, i) => index === i ? selected : item);
  const columns = visible.map((bar, i) => {
    return {
      id: i, label: label(i), ...shape(bar, floor, ceiling),
      volumeHeight: bar.volume / maxVolume * 100,
    };
  });
  const bottom = Math.min(selected.low, previous) - 0.05;
  const top = Math.max(selected.high, previous) + 0.05;
  const comparison = close > selected.open ? "高于" : close < selected.open ? "低于" : "等于";
  const average = averageClose(visible, index, 5);
  return {
    index, weekly, columns, period, label: label(index), low, high, cents: cents(close),
    edited: close !== original.close, close: price(close), open: price(selected.open),
    highest: price(selected.high), lowest: price(selected.low), previous: price(previous),
    volume: selected.volume, direction: summary.direction, change: signed(summary.change) + "%",
    changeTone: tone(summary.change), upper: price(summary.upper), lower: price(summary.lower),
    body: price(summary.body), shape: shape(selected, bottom, top),
    previousTop: (top - previous) / (top - bottom) * 100,
    average: average === null ? "选到第 5 根及以后，可以计算最近 5 个收盘价的平均值。" :
      "五期均线 = (" + visible.slice(index - 4, index + 1).map(item => price(item.close)).join(" + ") +
      ") ÷ 5 = " + average.toFixed(3) + " 元。",
    explanation: "收盘 " + price(close) + " 元" + comparison + "开盘 " + price(selected.open) +
      " 元，所以是" + summary.direction + "。计算" + period + "涨跌幅要换成上一" + period +
      "收盘价作分母，(" + price(close) + " − " + price(previous) + ") ÷ " +
      price(previous) + " = " + signed(summary.change) + "%（四舍五入）。",
    range: weekly ? "第 " + (index * 5 + 1) + " 至 " + ((index + 1) * 5) +
      " 日合成一根周线。取首日开盘、末日收盘、全周最高和最低，成交量逐日相加。" : "",
  };
}

module.exports = { candleView };
