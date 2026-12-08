export const CHINA_MOVERS_URL = "https://vip.stock.finance.sina.com.cn/mkt/#hs_a";
export const CHINA_MOVERS_LIMIT = 20;

export interface ChinaMover {
  symbol: string;
  name: string;
  price: number;
  previous: number;
  change: number;
  high: number;
  low: number;
  amount: number;
  turnover: number | null;
  time: string;
}

export interface ChinaMovers {
  checkedAt: string;
  date: string;
  time: string;
  phase: "intraday" | "close";
  total: number | null;
  gainers: ChinaMover[];
  losers: ChinaMover[];
}

export function chinaMoverUrl(symbol: string) {
  return "https://finance.sina.com.cn/realstock/company/" + symbol + "/nc.shtml";
}

const stock = /^(sh6\d{5}|sz[03]\d{5}|bj[489]\d{5})$/;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;

function number(value: unknown): number | null {
  if (typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function validMover(row: ChinaMover): boolean {
  return !!row && stock.test(row.symbol) && typeof row.name === "string" && !!row.name.trim() && row.name.length <= 40
    && clock.test(row.time) && row.time >= "09:25:00"
    && [row.price, row.previous, row.low, row.high, row.amount].every(n => Number.isFinite(n) && n > 0)
    && row.low <= row.price && row.price <= row.high
    && (row.turnover === null || Number.isFinite(row.turnover) && row.turnover >= 0)
    && Number.isFinite(row.change) && Math.abs((row.price / row.previous - 1) * 100 - row.change) <= 0.005;
}

function tradingTime(date: string, time: string) {
  return Date.parse(date + "T" + time + "+08:00");
}

function summary(rows: ChinaMover[]): Pick<ChinaMovers, "time" | "phase"> {
  const times = rows.map(row => row.time).sort();
  return { time: times.at(-1)!, phase: times[0] >= "15:00:00" ? "close" : "intraday" };
}

export function readChinaMovers(value: unknown, now: number): ChinaMovers | null {
  const data = value as ChinaMovers;
  if (!data || !Array.isArray(data.gainers) || !Array.isArray(data.losers)) return null;
  const date = new Date(data.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date) || !Number.isFinite(date.getTime())
    || date.toISOString().slice(0, 10) !== data.date || [0, 6].includes(date.getUTCDay())) return null;
  const checked = Date.parse(data.checkedAt);
  if (!Number.isFinite(checked) || checked > now + 60000 || tradingTime(data.date, data.time) > checked + 60000) return null;
  const rows = [...data.gainers, ...data.losers];
  if (!rows.every(validMover) || new Set(rows.map(row => row.symbol)).size !== rows.length) return null;
  if (data.total !== null && (!Number.isInteger(data.total) || data.total < rows.length)) return null;
  for (const list of [data.gainers, data.losers]) {
    if (!list.length || list.length > CHINA_MOVERS_LIMIT) return null;
    const direction = list === data.gainers ? 1 : -1;
    if (list.some((row, i) => direction * row.change <= 0 || i > 0 && direction * (row.change - list[i - 1].change) > 0)) return null;
  }
  const expected = summary(rows);
  return data.time === expected.time && data.phase === expected.phase ? data : null;
}

type Rank = Record<string, unknown>;

// The ranking supplies a clock but no date. Match its reference price, name, range
// and clock against a dated quote for the same stock in the index's session.
function matchedMover(rank: Rank, quote: string[] | undefined, date: string): ChinaMover | null {
  if (!quote || quote[30] !== date || !clock.test(quote[31]) || rank.name !== quote[0]
    || rank.code !== String(rank.symbol).slice(2) || number(rank.settlement) !== number(quote[2])) return null;
  const row: ChinaMover = {
    symbol: String(rank.symbol), name: quote[0], price: number(rank.trade) ?? NaN,
    previous: number(rank.settlement) ?? NaN, change: number(rank.changepercent) ?? NaN,
    high: number(rank.high) ?? NaN, low: number(rank.low) ?? NaN, amount: number(rank.amount) ?? NaN,
    turnover: number(rank.turnoverratio), time: String(rank.ticktime),
  };
  if (!validMover(row)) return null;
  const high = number(quote[4]), low = number(quote[5]), amount = number(quote[9]);
  if (!high || !low || !amount || high < low || low < 0 || amount < 0) return null;
  const closed = row.time >= "15:00:00" && quote[31] >= "15:00:00";
  if (closed) {
    if (number(quote[3]) !== row.price || high !== row.high || low !== row.low) return null;
  } else if (Math.abs(tradingTime(date, row.time) - tradingTime(date, quote[31])) > 180000) return null;
  if (quote[31] >= row.time && (high < row.high || low > row.low || amount + 1 < row.amount)) return null;
  return row;
}

export function parseChinaMovers(gainers: Rank[], losers: Rank[], total: unknown, quotes: string, now: number): ChinaMovers | null {
  const bySymbol = new Map<string, string[]>();
  for (const match of quotes.matchAll(/hq_str_((?:sh|sz|bj)\d{6})="([^"]*)"/g)) {
    bySymbol.set(match[1], match[2].split(","));
  }
  const date = bySymbol.get("sh000001")?.[30];
  if (!date || bySymbol.get("sz399001")?.[30] !== date) return null;
  function ranked(rows: Rank[], day: string) {
    const verified: ChinaMover[] = [];
    for (const rank of rows.slice(0, CHINA_MOVERS_LIMIT)) {
      const row = matchedMover(rank, bySymbol.get(String(rank.symbol)), day);
      // Never promote lower-ranked stocks into gaps in the source ranking.
      if (!row) break;
      verified.push(row);
    }
    return verified;
  }
  const up = ranked(gainers, date), down = ranked(losers, date);
  if (up.length < 10 || down.length < 10) return null;
  return readChinaMovers({
    checkedAt: new Date(now).toISOString(), date, ...summary([...up, ...down]),
    total: number(total), gainers: up, losers: down,
  }, now);
}

export function latestChinaMovers(candidates: (ChinaMovers | null)[]): ChinaMovers | null {
  const available = candidates.filter((item): item is ChinaMovers => item !== null);
  available.sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time)
    || b.gainers.length + b.losers.length - a.gainers.length - a.losers.length
    || Date.parse(a.checkedAt) - Date.parse(b.checkedAt));
  return available[0] || null;
}
