import type { Position } from "./positions.ts";

export type Risk = "steady" | "balanced" | "growth";
export const NUMERIC_PROFILE_FIELDS = ["cash", "income", "expense", "monthlyDebt", "priorityDebt", "nearTerm", "emergencyMonths", "maxLoss", "goldGrams", "goldCost", "goldPrice", "goldBudget", "fundUnits", "fundCost", "fundPrice"] as const;
export type NumericProfileField = typeof NUMERIC_PROFILE_FIELDS[number];

export interface Profile {
  positions?: Position[];
  mode: "demo" | "personal";
  cash: number;
  income: number;
  expense: number;
  monthlyDebt: number;
  priorityDebt: number;
  nearTerm: number;
  emergencyMonths: number;
  maxLoss: number;
  goldGrams: number;
  goldCost: number;
  goldPrice: number;
  goldBudget: number;
  fundUnits: number;
  fundCost: number;
  fundPrice: number;
  useGoldQuote: boolean;
  useFundNav: boolean;
  risk: Risk;
  savedAt?: string;
  filledFields?: NumericProfileField[];
}

export const EMPTY_PROFILE: Profile = {
  mode: "personal", cash: 0, income: 0, expense: 0, monthlyDebt: 0, priorityDebt: 0,
  nearTerm: 0, emergencyMonths: 0, maxLoss: 0, goldGrams: 0, goldCost: 0, goldPrice: 0,
  goldBudget: 0, fundUnits: 0, fundCost: 0, fundPrice: 0, useGoldQuote: false,
  useFundNav: false, risk: "balanced", filledFields: [],
};

export const DEMO: Profile = {
  mode: "demo", cash: 60000, income: 15000, expense: 6000,
  monthlyDebt: 0, priorityDebt: 0, nearTerm: 20000, emergencyMonths: 6,
  maxLoss: 10000, goldGrams: 20, goldCost: 18000, goldPrice: 1000,
  goldBudget: 40000, fundUnits: 10000, fundCost: 19000, fundPrice: 2,
  useGoldQuote: false, useFundNav: false, risk: "balanced",
};

export const RISK_MIX = {
  steady: { name: "稳健", stable: 0.65, equity: 0.25, gold: 0.10 },
  balanced: { name: "均衡", stable: 0.40, equity: 0.45, gold: 0.15 },
  growth: { name: "成长", stable: 0.20, equity: 0.65, gold: 0.15 },
} as const;

export function nonnegative(n: unknown): number {
  const v = Number(n);
  return Number.isFinite(v) && v >= 0 ? v : 0;
}

export function sanitizeProfile(value: Partial<Profile>): Profile {
  const p = { ...EMPTY_PROFILE, ...value };
  for (const k of NUMERIC_PROFILE_FIELDS) p[k] = nonnegative(p[k]);
  p.emergencyMonths = Math.min(24, Math.max(0, p.emergencyMonths));
  p.filledFields = Array.isArray(value.filledFields)
    ? NUMERIC_PROFILE_FIELDS.filter(key => value.filledFields!.includes(key)) : undefined;
  p.risk = p.risk in RISK_MIX ? p.risk : "balanced";
  p.mode = p.mode === "personal" ? "personal" : "demo";
  p.useGoldQuote = p.useGoldQuote === true;
  p.useFundNav = p.useFundNav === true;
  return p;
}

export interface ExtraBalances {
  equity: number; gold: number; stable: number; pnl: number; missingPrices: number; missingCosts: number;
}

export function calculate(p: Profile, prices?: { gold?: number | null; fund?: number | null; extra?: ExtraBalances }, shocks = { equity: 30, gold: 15, stable: 3 }) {
  const goldPrice = p.useGoldQuote && prices?.gold && prices.gold > 0 ? prices.gold : p.goldPrice;
  const fundPrice = p.useFundNav && prices?.fund && prices.fund > 0 ? prices.fund : p.fundPrice;
  const goldValue = p.goldGrams * goldPrice;
  const fundValue = p.fundUnits * fundPrice;
  const extra = prices?.extra ?? { equity: 0, gold: 0, stable: 0, pnl: 0, missingCosts: 0,
    missingPrices: p.positions?.filter(row => row.units > 0).length || 0 };
  const equityAssets = fundValue + extra.equity, goldAssets = goldValue + extra.gold;
  const total = p.cash + goldAssets + equityAssets + extra.stable;
  const monthlyEssential = p.expense + p.monthlyDebt;
  const emergency = monthlyEssential * p.emergencyMonths;
  const reserve = emergency + p.nearTerm + p.priorityDebt;
  const reserveGap = Math.max(0, reserve - p.cash);
  const freeCash = Math.max(0, p.cash - reserve);
  const longTerm = Math.max(0, total - reserve);
  const surplus = Math.max(0, p.income - monthlyEssential);
  const monthlyDeficit = Math.max(0, monthlyEssential - p.income);
  const mix = RISK_MIX[p.risk];
  const target = { stable: longTerm * mix.stable, equity: longTerm * mix.equity, gold: longTerm * mix.gold };
  const currentStress = goldAssets * shocks.gold / 100 + equityAssets * shocks.equity / 100 + extra.stable * shocks.stable / 100;
  const targetStress = target.stable * shocks.stable / 100 + target.equity * shocks.equity / 100 + target.gold * shocks.gold / 100;
  const goldRoom = Math.max(0, Math.min(p.goldBudget - p.goldCost, target.gold - goldAssets));
  const riskRoom = shocks.gold > 0 ? Math.max(0, (p.maxLoss - currentStress) / (shocks.gold / 100)) : 0;
  const missingValuations = extra.missingPrices + Number(p.goldGrams > 0 && goldPrice <= 0)
    + Number(p.fundUnits > 0 && fundPrice <= 0);
  const incomplete = p.emergencyMonths <= 0 || monthlyEssential <= 0 || missingValuations > 0;
  const conditionalGold = incomplete || reserveGap > 0 || monthlyDeficit > 0 ? 0 : Math.max(0, Math.min(7000, freeCash, goldRoom, riskRoom));
  return { goldPrice, fundPrice, goldValue, fundValue, total, emergency, reserve, reserveGap, freeCash, longTerm, surplus, monthlyDeficit, target, currentStress, targetStress, conditionalGold,
    extra, equityAssets, goldAssets, missingValuations, pnl: goldValue + fundValue - p.goldCost - p.fundCost + extra.pnl,
    goldWeight: total > 0 ? goldAssets / total * 100 : 0,
    equityWeight: total > 0 ? equityAssets / total * 100 : 0,
    emergencyCoverage: monthlyEssential > 0 ? Math.min(p.emergencyMonths, Math.max(0, p.cash - p.nearTerm - p.priorityDebt) / monthlyEssential) : p.emergencyMonths,
  };
}

export function money(n: number, decimals = 0): string {
  return new Intl.NumberFormat("zh-CN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);
}

export function quoteFresh(timestamp?: string | null, now = Date.now()): boolean {
  if (!timestamp) return false;
  const age = now - Date.parse(timestamp);
  return Number.isFinite(age) && age >= -60_000 && age <= 15 * 60_000;
}
