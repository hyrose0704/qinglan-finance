import type { Security } from "./portfolio.ts";

const dayMs = 86400000;
const windowSize = 20;
const validDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))
  && new Date(day).toISOString().slice(0, 10) === day;
const validPrice = (n: number) => Number.isFinite(n) && n > 0;

// Only dated, adjacent links count. A reference price without an observation date
// cannot establish continuity, even if it happens to equal an older price.
function observations(item: Security, day: string) {
  if (!validDay(day)) return [];
  const dates = Object.keys(item.closes).filter(d => d <= day && validDay(d)).sort();
  const end = dates.at(-1);
  if (!end || !validPrice(item.closes[end])) return [];
  let first = dates.length - 1;
  while (first > 0 && dates.length - 1 - first < windowSize) {
    const current = dates[first], before = dates[first - 1];
    if (item.previousDates?.[current] !== before || !validPrice(item.closes[before])
      || Date.parse(current) - Date.parse(before) > 15 * dayMs) break;
    first--;
  }
  return dates.slice(first).map(date => ({ date, price: item.closes[date] }));
}

function sampleDeviation(values: number[]) {
  const mean = values.reduce((sum, x) => sum + x, 0) / values.length;
  return Math.sqrt(values.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (values.length - 1));
}

export function peakDrawdown(points: { date: string; price: number }[]) {
  if (points.length < 2) return null;
  let high = points[0], peak = high, trough = high, worst = 0;
  for (const point of points.slice(1)) {
    if (point.price >= high.price) high = point;
    const loss = 1 - point.price / high.price;
    if (loss > worst) {
      worst = loss;
      peak = high;
      trough = point;
    }
  }
  return { worst, peak, trough, current: 1 - points[points.length - 1].price / high.price };
}

export function marketMethods(item: Security, day: string, units: number) {
  const points = observations(item, day);
  const last = points.at(-1);
  if (!last) return null;
  const first = points[0], count = points.length - 1;
  const stale = last.date !== day;
  const average = (n: number) => points.length >= n
    ? points.slice(-n).reduce((sum, p) => sum + p.price, 0) / n : null;
  const returns: number[] = [];
  for (let i = 1; i < points.length; i++) {
    returns.push(Math.log(points[i].price) - Math.log(points[i - 1].price));
  }
  // Thinly disclosed or weekly series cannot safely be annualized as daily observations.
  const sparse = count === windowSize && Date.parse(last.date) - Date.parse(first.date) > 45 * dayMs;
  const sigma = count === windowSize && !sparse ? sampleDeviation(returns) : null;
  const position = item.kind !== "index" && Number.isFinite(units) && units > 0 ? units * last.price : null;
  const scenarios = sigma === null || stale ? [] : [1, 5].map(periods => {
    const move = (sign: number) => {
      const change = Math.expm1(sign * sigma * Math.sqrt(periods));
      return { change, price: last.price * (1 + change), impact: position === null ? null : position * change };
    };
    return { periods, down: move(-1), up: move(1) };
  });
  return {
    first, last, count, stale, sparse, scenarios,
    interval: count ? last.price / first.price - 1 : null,
    drawdown: peakDrawdown(points),
    annual: sigma === null ? null : sigma * Math.sqrt(252),
    short: average(5), long: average(20),
  };
}
