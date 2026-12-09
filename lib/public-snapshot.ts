type Snapshot = "market.json" | "brief.json" | "radar.json" | "china-radar.json" | "china-movers.json"
  | "catalog.json" | "security-news.json" | "fx-history.json" | "readings.json";

async function read(url: string) {
  const response = await fetch(url, {
    credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return response.json();
}

// The desktop assistant serves a static build. Prefer the newest published snapshot there,
// retaining the bundled copy when offline or while a new Pages deployment propagates.
export async function readPublicSnapshot(file: Snapshot): Promise<unknown> {
  const path = file + "?t=" + Math.floor(Date.now() / 60000);
  const bundled = read(import.meta.env.BASE_URL + path);
  if (!import.meta.env.PROD || !["localhost", "127.0.0.1"].includes(location.hostname)) return bundled;
  const [local, live] = await Promise.allSettled([bundled, read("https://hyrose0704.github.io/qinglan-finance/" + path)]);
  if (live.status === "rejected") return bundled;
  if (local.status === "rejected") return live.value;
  function timestamp(data: { fetchedAt?: string; checkedAt?: string; editions?: { updatedAt?: string; generatedAt: string }[] }) {
    const edition = data?.editions?.[0];
    return Date.parse(data?.fetchedAt ?? data?.checkedAt ?? edition?.updatedAt ?? edition?.generatedAt ?? "") || 0;
  }
  return timestamp(live.value) >= timestamp(local.value) ? live.value : local.value;
}
