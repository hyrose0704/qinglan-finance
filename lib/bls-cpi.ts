const archivePattern = /^https:\/\/www\.bls\.gov\/news\.release\/archives\/cpi_(\d{2})(\d{2})(\d{4})\.htm$/;
const months = "January February March April May June July August September October November December".split(" ");

export function isBlsCpiArchive(url: unknown): url is string {
  return typeof url === "string" && archivePattern.test(url);
}

// BLS serves Atom at cpi.rss. The feed timestamp is not the release's embargo time.
export function cpiArchiveLinks(xml: string): string[] {
  if (xml.length > 500000 || /<!DOCTYPE|<!ENTITY/i.test(xml)) return [];
  const links = [...xml.matchAll(/<(entry|item)\b[^>]*>([\s\S]*?)<\/\1>/gi)].flatMap(([, , body]) =>
    [...body.matchAll(/<link\b([^>]*)>([^<]*)/gi)].flatMap(([, attrs, inner]) => {
      const url = /\bhref\s*=\s*(["'])(.*?)\1/i.exec(attrs)?.[2] || inner?.trim();
      return isBlsCpiArchive(url) ? [url] : [];
    }));
  const day = (url: string) => {
    const [, m, d, y] = archivePattern.exec(url)!;
    return y + m + d;
  };
  return [...new Set(links)].sort((a, b) => day(b).localeCompare(day(a)));
}

export function parseBlsCpiRelease(html: string, url: string | null, now: number) {
  const archive = url && archivePattern.exec(url);
  if (url && !archive || !Number.isFinite(now) || html.length > 3000000) return null;
  const header = html.slice(0, 100000);
  const title = /<title>\s*(Consumer Price Index News Release[^<]{0,180})<\/title>/i.exec(header)?.[1].replace(/\s+/g, " ").trim();
  const release = /transmission of material in this release is embargoed until\s+(\d{1,2}):(\d{2})\s+(a\.m\.|p\.m\.)\s+\(ET\)\s+\w+,\s+(\w+)\s+(\d{1,2}),\s+(\d{4})/i.exec(header);
  if (!title || !release) return null;
  const [, h, min, meridiem, monthName, day, year] = release;
  const month = months.findIndex(m => m.toLowerCase() === monthName.toLowerCase()) + 1;
  const hour = Number(h) % 12 + (meridiem.toLowerCase() === "p.m." ? 12 : 0);
  if (!month || Number(h) < 1 || Number(h) > 12 || Number(min) > 59 || (archive && (Number(day) !== Number(archive[2]) ||
      month !== Number(archive[1]) || year !== archive[3]))) return null;
  const local = Date.UTC(Number(year), month - 1, Number(day), hour, Number(min));
  const eastern = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23",
  });
  const candidates = [4, 5].map(offset => local + offset * 3600000).filter(time => {
    const parts = Object.fromEntries(eastern.formatToParts(time).map(p => [p.type, Number(p.value)]));
    return parts.year === Number(year) && parts.month === month && parts.day === Number(day) && parts.hour === hour && parts.minute === Number(min);
  });
  if (candidates.length !== 1 || candidates[0] > now) return null;
  // The current release page is mutable; always cite its corresponding dated archive.
  const canonical = url || `https://www.bls.gov/news.release/archives/cpi_${String(month).padStart(2, "0")}${day.padStart(2, "0")}${year}.htm`;
  return { title, url: canonical, publishedAt: new Date(candidates[0]).toISOString() };
}
