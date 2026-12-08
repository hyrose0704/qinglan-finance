import { useEffect, useState } from "react";
import { readPublicSnapshot } from "@/lib/public-snapshot";

export function useMarketSnapshot<T>(
  file: Parameters<typeof readPublicSnapshot>[0],
  parse: (value: unknown, now: number) => T | null,
) {
  const [snapshot, setSnapshot] = useState<T | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const next = parse(await readPublicSnapshot(file), Date.now());
        if (!next) throw Error("Missing market snapshot");
        if (active) { setSnapshot(next); setError(false); }
      } catch { if (active) setError(true); }
    }
    void refresh();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 300000);
    return () => { active = false; clearInterval(timer); };
  }, [file, parse]);
  return { snapshot, error };
}
