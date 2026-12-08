// Rates are decimals over one user-selected interval. FX is quote currency per
// unit of the underlying currency. Only the exposed sleeve receives the FX move.
export function fundScenario(spot: number, nav: number, exposure: number, underlying: number,
  fx: number, drag: number, endPremium: number) {
  if (![spot, nav, exposure, underlying, fx, drag, endPremium].every(Number.isFinite)
    || spot <= 0 || nav <= 0 || exposure < 0 || exposure > 1 || underlying < -1
    || fx <= -1 || drag < 0 || drag >= 1 || endPremium <= -1) return null;
  const startingPremium = spot / nav - 1;
  const exposedFactor = (1 + underlying) * (1 + fx);
  const endNav = nav * (1 - exposure + exposure * exposedFactor) * (1 - drag);
  const endPrice = endNav * (1 + endPremium);
  const breakEven = exposure > 0
    ? (spot / (nav * (1 - drag) * (1 + endPremium)) - 1 + exposure) / (exposure * (1 + fx)) - 1
    : null;
  return { startingPremium, endNav, endPrice, change: endPrice / spot - 1, breakEven };
}
