import type { Profile } from "./finance.ts";
import type { MorningEdition } from "./morning-brief.ts";
import { isCalendarDay } from "./brief-prices.ts";

type HoldingState = "estimated" | "zero" | "missing-quantity" | "missing-price";
export interface BriefHoldingImpact {
  id: "domestic" | "fund";
  name: string;
  unit: "克" | "份";
  quantity: number | null;
  state: HoldingState;
  amount: number | null;
  unitChange: number | null;
  previousDate: string | null;
  note: string;
  exitLesson: string;
  exitLabel: string;
  exitExample?: string;
}

const holdings = [
  { id: "domestic", name: "国内黄金 Au99.99", field: "goldGrams", unit: "克", priceUnit: "元/克",
    exitLesson: "gold-exit-price", exitLabel: "用回购报价算到手金额" },
  { id: "fund", name: "万家纳指100 C（019442）", field: "fundUnits", unit: "份", priceUnit: "元/份",
    exitLesson: "fund-share-class-cost", exitLabel: "核对 A、C 份额与赎回费用" },
] as const;

function holdingImpact(profile: Profile, edition: MorningEdition, holding: (typeof holdings)[number]): BriefHoldingImpact {
  const { id, name, field, unit, priceUnit } = holding;
  const movement = edition.movements.find(row => row.id === id && row.unit === priceUnit);
  const price = movement?.value, prior = movement?.previousValue, priorDay = movement?.previousDate;
  const comparable = movement?.date === edition.reviewDate && !movement.comparisonNote && isCalendarDay(edition.reviewDate)
    && isCalendarDay(priorDay) && priorDay < edition.reviewDate
    && typeof price === "number" && Number.isFinite(price) && price > 0
    && typeof prior === "number" && Number.isFinite(prior) && prior > 0;
  const unitChange = comparable ? price - prior : null;
  const basis = { id, name, unit, unitChange, previousDate: comparable ? priorDay : null,
    exitLesson: holding.exitLesson, exitLabel: holding.exitLabel };
  const quantity = profile[field];
  const filled = profile.mode === "demo" || (profile.filledFields
    ? profile.filledFields.includes(field) : quantity > 0);
  if (!filled || !Number.isFinite(quantity) || quantity < 0) {
    const note = !profile.filledFields && quantity === 0 ? "旧档案中的零值尚待确认。" : "请在资产档案中填写数量。";
    return { ...basis, state: "missing-quantity", quantity: null, amount: null, note };
  }
  if (quantity === 0) return { ...basis, state: "zero", quantity, amount: 0, note: "档案中已填写零持仓。" };

  let exitExample: string | undefined;
  const observed = Date.parse(movement?.collectedAt || "");
  const cutoff = Date.parse(edition.cutoff);
  if (movement?.date === edition.reviewDate && isCalendarDay(edition.reviewDate) && price != null
    && price > 0 && Number.isFinite(price * quantity) && Number.isFinite(observed) && Number.isFinite(cutoff)) {
    const timing = observed > cutoff || Date.parse(movement.supplementedAt || "") > cutoff
      ? "本期 09:00 后收录的行情，供事后回看。" : "";
    if (id === "domestic" && price > 5) {
      exitExample = timing + `以 ${edition.reviewDate} 收盘 ${price.toFixed(2)} 元/克为参照。假设回购报价低 5 元/克，全部克数均获认可且没有另收费用，按当前 ${quantity} 克估算可收 ${((price - 5) * quantity).toFixed(2)} 元。实际报价请查回购渠道。`;
    } else if (id === "fund") {
      const gross = quantity * price;
      exitExample = timing + `以 ${edition.reviewDate} 单位净值 ${price.toFixed(4)} 元和当前 ${quantity} 份估算，赎回前金额为 ${gross.toFixed(2)} 元。假设全部份额适用同一档费率，费率每相差 0.10 个百分点，到手金额相差 ${(gross * 0.001).toFixed(2)} 元。实际金额按确认净值及各笔持有期核对。`;
    }
  }
  const amount = unitChange === null ? null : quantity * unitChange;
  if (amount === null || !Number.isFinite(amount)) {
    const note = movement?.comparisonNote || (id === "domestic"
      ? "缺少复盘日及上一交易日可比的 Au99.99 收盘价。"
      : "缺少复盘日及上一净值日可比的人民币单位净值。");
    return { ...basis, state: "missing-price", quantity, amount: null, note, exitExample };
  }
  return { ...basis, state: "estimated", quantity, amount, exitExample, note: id === "domestic"
    ? "按上金所收盘价差估算，平台实际买卖价和费用可能不同。"
    : "按人民币单位净值差估算，另行发放的分红和交易费用需单独核对。" };
}

export function briefHoldingsImpact(profile: Profile, edition: MorningEdition) {
  const rows = holdings.map(holding => holdingImpact(profile, edition, holding));
  const knownSum = rows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
  const complete = rows.every(row => row.amount !== null);
  const hasEstimate = rows.some(row => row.state === "estimated");
  return { rows, total: complete ? knownSum : null, subtotal: !complete && hasEstimate ? knownSum : null };
}
