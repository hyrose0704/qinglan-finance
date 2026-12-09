import type { Point } from "./market.ts";
import { shiftDay } from "./domestic-gold.ts";

// Eastmoney uses NDX for the Composite, not the exchange's NDX shorthand.
export const NDX_SECID = "100.NDX100";
export const NDX_URL = "https://emwap.eastmoney.com/quote/stock/100.NDX100.html";

function validDay(date: string): boolean {
  const time = Date.parse(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}

export function closedUsDay(now: number, bufferMinutes = 0): string {
  // Some mini program runtimes lack time zone formatting. Use the later
  // standard-time close (21:00 UTC) so a summer session can only appear late.
  if (typeof Intl === "undefined" || !Intl.DateTimeFormat?.prototype.formatToParts) {
    return new Date(now - (21 * 60 + bufferMinutes) * 60000).toISOString().slice(0, 10);
  }
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map(p => [p.type, p.value]));
  const nyDay = `${parts.year}-${parts.month}-${parts.day}`;
  const closed = Number(parts.hour) * 60 + Number(parts.minute) >= 16 * 60 + bufferMinutes;
  return closed ? nyDay : shiftDay(nyDay, -1);
}

export function parseNdxKline(payload: unknown, now: number): Point[] {
  const data = (payload as { data?: { code?: unknown; market?: unknown; klines?: unknown[] } })?.data;
  if (data?.code !== "NDX100" || data.market !== 100 || !Array.isArray(data.klines)) return [];
  const through = closedUsDay(now, 75);
  return mergeNdxHistory(data.klines.flatMap(row => {
    if (typeof row !== "string") return [];
    const [date, , price] = row.split(",");
    if (!validDay(date) || date > through
      || !/^\d+(?:\.\d+)?$/.test(price)) return [];
    return [{ date, value: Number(price) }];
  }));
}

// Later trusted series wins on a date; never splice in an unverified provider.
export function mergeNdxHistory(...series: Point[][]): Point[] {
  const dates = new Map<string, Point>();
  for (const rows of series) for (const row of rows) {
    if (row && validDay(row.date) && Number.isFinite(row.value) && row.value > 0) dates.set(row.date, row);
  }
  return [...dates.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-120);
}
