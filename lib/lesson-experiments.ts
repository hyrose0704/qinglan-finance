const nonnegative = (...xs: number[]) => xs.every(x => Number.isFinite(x) && x >= 0);

export function rentalCashFlow(price: number, rent: number, vacant: number, expenses: number,
  principal: number, interest: number, priceChangePct: number) {
  if (!price || !nonnegative(price, rent, vacant, expenses, principal, interest) || vacant > 12
    || !Number.isFinite(priceChangePct) || priceChangePct < -100) return null;
  const collected = rent * (12 - vacant);
  const operating = collected - expenses;
  const afterDebt = operating - principal - interest;
  const marketChange = price * (priceChangePct / 100);
  const result = { collected, operating, afterDebt, marketChange, grossYield: rent * 12 / price,
    netYield: operating / price, equityChange: operating - interest + marketChange };
  return Object.values(result).every(Number.isFinite) ? result : null;
}

// Two neighbourhoods with fixed starting prices. This illustrates the mix effect only.
export function housingMix(oldPct: number, newPct: number, changeA: number, changeB: number) {
  if (![oldPct, newPct].every(x => Number.isFinite(x) && x >= 0 && x <= 100)
    || ![changeA, changeB].every(x => Number.isFinite(x) && x > -100)) return null;
  const average = (pct: number, a: number, b: number) => (pct * a + (100 - pct) * b) / 100;
  const before = average(oldPct, 30000, 10000);
  const a = 30000 * (1 + changeA / 100), b = 10000 * (1 + changeB / 100);
  const current = average(newPct, a, b), fixed = average(oldPct, a, b);
  if (![current, fixed].every(Number.isFinite)) return null;
  return { before, current, fixed, observedRate: current / before - 1, fixedRate: fixed / before - 1 };
}

export function goldSale(grams: number, bidPerGram: number, extraFee: number, totalCost: number) {
  if (!nonnegative(grams, bidPerGram, extraFee, totalCost) || grams === 0 || bidPerGram === 0) return null;
  const net = grams * bidPerGram - extraFee;
  const pnl = net - totalCost;
  const breakEven = (totalCost + extraFee) / grams;
  return [net, pnl, breakEven].every(Number.isFinite) ? { net, pnl, breakEven } : null;
}

export function goalFunding(target: number, principal: number, months: number, monthlyPct: number, saving: number) {
  if (!nonnegative(target, principal, saving) || !Number.isInteger(months) || months < 1 || months > 600
    || !Number.isFinite(monthlyPct) || monthlyPct <= -100 || monthlyPct > 100) return null;
  const rate = monthlyPct / 100;
  const exponent = months * Math.log1p(rate);
  const startingFuture = principal * Math.exp(exponent);
  const factor = rate === 0 ? months : Math.expm1(exponent) / rate;
  const required = Math.max(0, (target - startingFuture) / factor);
  const projected = startingFuture + saving * factor;
  return [required, projected].every(Number.isFinite) ? { required, projected, gap: projected - target } : null;
}

export function withdrawalPath(principal: number, withdrawal: number, firstPct: number, secondPct: number) {
  if (!nonnegative(principal, withdrawal)
    || ![firstPct, secondPct].every(rate => Number.isFinite(rate) && rate >= -100)) return null;
  let balance = principal, unmet = 0;
  const years = [firstPct, secondPct].map(rate => {
    const available = balance * (1 + rate / 100);
    const taken = Math.min(available, withdrawal);
    unmet += withdrawal - taken;
    balance = available - taken;
    return { balance, taken };
  });
  return Number.isFinite(balance) && Number.isFinite(unmet) ? { years, balance, unmet } : null;
}

export function signalEvidence(total: number, wins: number, hits: number, falseAlarms: number) {
  if (![total, wins, hits, falseAlarms].every(Number.isSafeInteger)
    || !nonnegative(total, wins, hits, falseAlarms) || !total || wins > total || hits > wins || falseAlarms > total - wins) return null;
  const triggered = hits + falseAlarms;
  return {
    triggered, missed: wins - hits, correctNegatives: total - wins - falseAlarms,
    prior: wins / total, recall: wins ? hits / wins : null,
    falsePositiveRate: total > wins ? falseAlarms / (total - wins) : null,
    posterior: triggered ? hits / triggered : null,
  };
}

export function safetyMargin(price: number, annualCash: number, requiredPct: number) {
  if (!nonnegative(price, annualCash, requiredPct) || !price || !requiredPct) return null;
  const value = annualCash * 100 / requiredPct;
  const discount = value > 0 ? 1 - price / value : null;
  const priceChange = value / price - 1;
  const breakEvenCash = price * requiredPct / 100;
  return [value, discount ?? 0, priceChange, breakEvenCash].every(Number.isFinite)
    ? { value, discount, priceChange, breakEvenCash } : null;
}
