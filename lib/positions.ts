export interface Position {
  symbol: string;
  name: string;
  kind: "stock" | "etf" | "fund" | "index";
  currency: "CNY" | "USD";
  units: number;
  cost: number | null;
  bucket: "equity" | "gold" | "stable";
  manualPrice: number | null;
}

export const MAX_POSITIONS = 200;

function validAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100000000000;
}

export function readPositions(value: unknown): Position[] {
  if (!Array.isArray(value) || value.length > MAX_POSITIONS) throw Error(`自选列表最多保存 ${MAX_POSITIONS} 项。`);
  const seen = new Set<string>();
  return value.map((item: Position) => {
    if (!item || typeof item.symbol !== "string" || typeof item.name !== "string"
      || !item.name.trim() || Array.from(item.name).length > 80 || /[\u0000-\u001f\u007f]/.test(item.name)) {
      throw Error("请核对自选标的名称和代码。");
    }
    const { symbol, name, kind, currency, units, cost, bucket, manualPrice } = item;
    const domestic = /^(sh|sz|bj|fund)\d{6}$/.test(symbol);
    if ((!domestic && !/^[A-Z][A-Z0-9.-]{0,19}$/.test(symbol))
      || currency !== (domestic ? "CNY" : "USD") || !["stock", "etf", "fund", "index"].includes(kind)
      || (kind === "fund") !== symbol.startsWith("fund") || !["equity", "gold", "stable"].includes(bucket)) {
      throw Error("请核对自选标的代码、币种和资产类别。");
    }
    if (seen.has(symbol)) throw Error("同一标的只能保存一次，请编辑已有记录。");
    seen.add(symbol);
    if (!validAmount(units) || cost !== null && !validAmount(cost)
      || manualPrice !== null && (!validAmount(manualPrice) || manualPrice === 0)) {
      throw Error("请核对持仓数量和总成本。手动价格请填正数或留空。");
    }
    if (units > 0 && (kind === "index" || symbol === "fund019442")) {
      throw Error("指数只支持关注。万家 019442 的份额请在资金档案中填写。");
    }
    return { symbol, name: name.trim(), kind, currency, units, cost, bucket, manualPrice };
  });
}
