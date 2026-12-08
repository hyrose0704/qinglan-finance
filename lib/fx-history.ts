export const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml";
export interface FxHistory { checkedAt: string; rates: Record<string, number> }

export function readFx(value: unknown, now: number): FxHistory | null {
  const data = value as FxHistory;
  if (!data?.rates || !(Date.parse(data.checkedAt) <= now + 60000)) return null;
  const entries = Object.entries(data.rates);
  if (!entries.length || !entries.every(([date, rate]) => /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Date.parse(date) <= now && new Date(date).toISOString().slice(0, 10) === date && Number.isFinite(rate) && rate > 0)) return null;
  return data;
}

export function parseEcb(xml: string, now: number): FxHistory | null {
  const rates: Record<string, number> = {};
  for (const part of xml.split(/<Cube\s+time=/).slice(1)) {
    const date = part.match(/^["']([\d-]+)["']/)?.[1];
    const usd = Number(part.match(/currency=["']USD["']\s+rate=["']([\d.]+)["']/)?.[1]);
    const cny = Number(part.match(/currency=["']CNY["']\s+rate=["']([\d.]+)["']/)?.[1]);
    if (date && usd > 0 && cny > 0) rates[date] = cny / usd;
  }
  return readFx({ checkedAt: new Date(now).toISOString(), rates }, now);
}
