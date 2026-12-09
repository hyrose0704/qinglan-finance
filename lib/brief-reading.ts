import { readingsAt, type Reading, type Readings } from "./research-readings.ts";
import type { Insight } from "./brief-insights.ts";
import type { MorningEdition } from "./morning-brief.ts";

// The publication is background for a question. Only the edition's own dated
// news analysis can nominate an event as a possible driver of the move.
const related: Record<string, string[]> = {
  "gold-premium": ["fx-attribution", "real-yields", "policy-surprise"],
  "tracking-difference": ["index-lookthrough", "fx-attribution", "real-yields", "policy-surprise"],
  qdii: ["fx-attribution", "index-lookthrough"],
  "portfolio-stress": ["credit-spreads", "yield-curve", "repo-liquidity"],
  "earnings-expectations": ["gross-margin", "revenue-drivers", "cycle-normalization"],
  "return-attribution": ["index-lookthrough", "macro-transmission"],
  "benchmark-map": ["index-lookthrough", "macro-transmission"],
  "etf-premium": ["index-lookthrough", "repo-liquidity"],
};

export function matchBriefReadings(snapshot: Readings | null, edition: MorningEdition, cards: Insight[]) {
  const selected = new Map<Insight, Reading>();
  const used = new Set<string>();
  const earliest = Date.parse(edition.cutoff) - 90 * 86400000;
  const available = readingsAt(snapshot, edition.cutoff).filter(item => Date.parse(item.publishedAt) >= earliest);
  const start = Date.parse(edition.reviewDate + "T00:00:00+08:00");
  const news = (edition.news || []).filter(item =>
    Date.parse(item.publishedAt) >= start && Date.parse(item.publishedAt) <= Date.parse(edition.cutoff));
  const currentTopics = new Set<string>();
  for (const item of news) {
    if (item.sourceId === "cpi" || /通胀|\bCPI\b|inflation/i.test(item.title)) currentTopics.add("inflation-base");
    if (item.sourceId === "fed" || item.topics.includes("rates")) currentTopics.add("policy-surprise");
    if (item.topics.includes("fx")) currentTopics.add("fx-attribution");
  }
  // Give exact matches priority before looking for broader context.
  for (const exact of [true, false]) {
    for (const card of cards) {
      if (selected.has(card)) continue;
      const topics = new Set(exact ? [card.lessonId] : related[card.lessonId] || []);
      if (!exact && card.asset && currentTopics.has("inflation-base")) topics.add("inflation-base");
      const candidates = available.filter(row => !used.has(row.url) && topics.has(row.lessonId));
      const item = candidates.find(row => currentTopics.has(row.lessonId)) || candidates[0];
      if (!item) continue;
      selected.set(card, item);
      used.add(item.url);
    }
  }
  return selected;
}
