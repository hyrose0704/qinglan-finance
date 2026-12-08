import { useEffect, useMemo, useState } from "react";
import type { Profile } from "@/lib/finance";
import type { Radar } from "@/lib/market-radar";
import { readRadar } from "@/lib/market-radar";
import { readFx } from "@/lib/fx-history";
import { loadCatalogHistory, readCatalog, type CatalogItem } from "@/lib/security-catalog";
import { dedicatedFund, latestPrice, trackedSecurities, valuePortfolio, withFallback, type Security } from "@/lib/portfolio";
import { useMarketSnapshot } from "./useMarketSnapshot";

export function usePortfolio(profile: Profile, china: Radar | null, searching: boolean, preview = "") {
  const needed = searching || !!profile.positions?.length;
  const catalog = useMarketSnapshot("catalog.json", readCatalog, needed, 1800000);
  const us = useMarketSnapshot("radar.json", readRadar, needed);
  const fx = useMarketSnapshot("fx-history.json", readFx, needed);
  const fixed = useMemo(() => trackedSecurities(china, us.snapshot), [china, us.snapshot]);
  const [history, setHistory] = useState(new Map<string, CatalogItem>());
  const directory = useMemo(() => {
    const items = new Map<string, Security>(fixed);
    for (const item of catalog.snapshot || []) {
      items.set(item.symbol, withFallback(fixed.get(item.symbol), item));
    }
    if (!items.has(dedicatedFund)) items.set(dedicatedFund, {
      symbol: dedicatedFund, name: "万家纳斯达克100指数 C", kind: "fund", currency: "CNY",
      url: "https://fundf10.eastmoney.com/jjjz_019442.html", closes: {}, provider: "天天基金",
    });
    return items;
  }, [fixed, catalog.snapshot]);
  const previewItem = directory.get(preview);
  const symbols = [...new Set([...(profile.positions || []).map(p => p.symbol), ...(previewItem ? [previewItem.symbol] : [])])]
    .filter(symbol => {
      const primary = latestPrice(fixed.get(symbol));
      return !primary || primary.date < (latestPrice(directory.get(symbol))?.date || "");
    }).sort().join(",");
  useEffect(() => {
    setHistory(new Map());
    if (!symbols || !catalog.snapshot) return;
    let active = true;
    const wanted = new Set(symbols.split(","));
    const pending = catalog.snapshot.filter(item => wanted.has(item.symbol));
    async function supplement() {
      for (let start = 0; active && start < pending.length; start += 5) {
        const results = await Promise.allSettled(pending.slice(start, start + 5).map(item => loadCatalogHistory(item)));
        if (!active) return;
        setHistory(previous => {
          const next = new Map(previous);
          for (const result of results) {
            if (result.status === "fulfilled") next.set(result.value.symbol, result.value);
          }
          return next;
        });
      }
    }
    void supplement();
    return () => { active = false; };
  }, [symbols, catalog.snapshot]);

  const items = useMemo(() => {
    const selected = new Map<string, Security>();
    const resolve = (symbol: string) => {
      const supplement = history.get(symbol);
      return supplement ? withFallback(fixed.get(symbol), supplement) : directory.get(symbol);
    };
    if (previewItem) selected.set(preview, resolve(preview)!);
    for (const p of profile.positions || []) {
      const item = resolve(p.symbol);
      if (!item || item.currency !== p.currency || item.kind !== p.kind) continue;
      selected.set(item.symbol, item);
      const peer = item.peer && directory.get(item.peer);
      if (peer) selected.set(peer.symbol, peer);
    }
    return selected;
  }, [directory, fixed, history, profile.positions, previewItem, preview]);
  const values = useMemo(() => valuePortfolio(profile.positions || [], items, fx.snapshot), [profile.positions, items, fx.snapshot]);
  return { directory, items, values, fx: fx.snapshot, loading: !catalog.snapshot && !catalog.error, error: catalog.error };
}

export type Portfolio = ReturnType<typeof usePortfolio>;
