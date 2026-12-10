export type Candle = {
  open: number; high: number; low: number; close: number; volume: number;
};

// Three fictional five-session weeks. Prices are in yuan, volume in 10,000 shares.
export const firstPrevious = 10;
export const bars: Candle[] = [
  { open: 10.80, high: 11.20, low: 10.10, close: 10.40, volume: 180 },
  { open: 10.05, high: 10.42, low: 9.96, close: 10.25, volume: 119 },
  { open: 10.25, high: 10.56, low: 9.91, close: 10.25, volume: 92 },
  { open: 10.23, high: 10.72, low: 10.21, close: 10.64, volume: 148 },
  { open: 10.65, high: 10.94, low: 10.50, close: 10.86, volume: 155 },
  { open: 10.90, high: 11.03, low: 10.60, close: 10.72, volume: 107 },
  { open: 10.71, high: 10.85, low: 10.39, close: 10.44, volume: 103 },
  { open: 10.40, high: 10.77, low: 10.31, close: 10.73, volume: 115 },
  { open: 10.79, high: 11.05, low: 10.67, close: 10.96, volume: 132 },
  { open: 10.97, high: 11.06, low: 10.72, close: 10.82, volume: 100 },
  { open: 11.18, high: 11.65, low: 11.12, close: 11.53, volume: 265 },
  { open: 11.50, high: 11.58, low: 10.85, close: 10.91, volume: 241 },
  { open: 10.89, high: 11.02, low: 10.45, close: 10.69, volume: 175 },
  { open: 10.62, high: 10.96, low: 10.53, close: 10.88, volume: 125 },
  { open: 10.90, high: 11.23, low: 10.83, close: 11.14, volume: 152 },
];

export function describeCandle(bar: Candle, previous: number) {
  const { open, high, low, close } = bar;
  return {
    body: Math.abs(close - open),
    upper: high - Math.max(open, close),
    lower: Math.min(open, close) - low,
    change: (close / previous - 1) * 100,
    direction: close > open ? "阳线" : close < open ? "阴线" : "十字线",
  } as const;
}

export function aggregateCandles(rows: Candle[]): Candle {
  if (!rows.length) throw new RangeError("至少需要一个交易日");
  return {
    open: rows[0].open,
    high: Math.max(...rows.map(row => row.high)),
    low: Math.min(...rows.map(row => row.low)),
    close: rows[rows.length - 1].close,
    volume: rows.reduce((total, row) => total + row.volume, 0),
  };
}

export function averageClose(rows: Candle[], index: number, period: number) {
  if (!Number.isInteger(period) || period < 1 || index < period - 1 || index >= rows.length) return null;
  return rows.slice(index - period + 1, index + 1).reduce((sum, row) => sum + row.close, 0) / period;
}
