type Amount = number | null;

const positive = (value: Amount): value is number => value !== null && Number.isFinite(value) && value > 0;
const finite = (value: number) => Number.isFinite(value) ? value : null;

export function valuationNumber(text: string): Amount {
  const raw = text.trim();
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) ? finite(Number(raw)) : null;
}

// Comparisons are in the security's trading currency. Neither model estimates realized returns.
export function compareValue(value: Amount, price: Amount, units: number) {
  if (!positive(value) || !positive(price)) return { percent: null, impact: null };
  return {
    percent: finite((value / price - 1) * 100),
    impact: positive(units) ? finite((value - price) * units) : null,
  };
}

// At the end of year one, the year's EPS is trailing EPS for that date.
export function earningsScenario(eps: Amount, pe: Amount, price: Amount, units: number) {
  const value = positive(eps) && positive(pe) ? finite(eps * pe) : null;
  const requiredEps = positive(price) && positive(pe) ? finite(price / pe) : null;
  return { value, requiredEps, ...compareValue(value, price, units) };
}

export function gordonValue(dividend: Amount, requiredPct: Amount, growthPct: Amount) {
  if (!positive(dividend) || !positive(requiredPct) || growthPct === null || !Number.isFinite(growthPct)
    || growthPct <= -100 || growthPct >= requiredPct) return null;
  const nextDividend = dividend * (1 + growthPct / 100);
  return finite(nextDividend * 100 / (requiredPct - growthPct));
}

export function dividendSensitivity(dividend: Amount, requiredPct: number, growthPct: number) {
  return [-1, 0, 1].map(dr => ({
    requiredPct: requiredPct + dr,
    cells: [-1, 0, 1].map(dg => ({
      growthPct: growthPct + dg,
      value: gordonValue(dividend, requiredPct + dr, growthPct + dg),
    })),
  }));
}
