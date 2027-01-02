const {
  mergeBriefArchives, readBriefArchive, normalizeIndexQuote, readReadings, readFx,
  readChinaRadar, readRadar, readCatalog, trackedSecurities, withFallback,
} = require("./shared.js");

function checkedMarket(value) {
  if (!value || !Array.isArray(value.quotes) || !Number.isFinite(Date.parse(value.fetchedAt))) return null;
  if (!Array.isArray(value.histories?.nasdaq)) return null;
  return normalizeIndexQuote(value);
}

function moreRecent(older, other) {
  return other && (!older || Date.parse(other.fetchedAt) >= Date.parse(older.fetchedAt)) ? other : older;
}

function newerCheck(current, incoming) {
  return incoming && (!current || Date.parse(incoming.checkedAt) >= Date.parse(current.checkedAt)) ? incoming : current;
}

// Fetch the shared directory once. Filter locally before expanding thousands of price histories.
function positionPrices(info, positions) {
  const items = new Map();
  const directory = trackedSecurities(info.china, info.us);
  const wanted = new Set(positions.map(position => position.symbol));
  if (wanted.size && Array.isArray(info.catalog?.rows)) {
    const rows = info.catalog.rows.filter(row => Array.isArray(row) && wanted.has(row[0]));
    for (const item of readCatalog({ checkedAt: info.catalog.checkedAt, rows }, Date.now()) || []) {
      directory.set(item.symbol, withFallback(directory.get(item.symbol), item));
    }
  }
  for (const position of positions) {
    const item = directory.get(position.symbol);
    if (item?.kind === position.kind && item.currency === position.currency) items.set(item.symbol, item);
  }
  return { items, directory };
}

function createMarketStore(published, request, readSetting, writeSetting) {
  const publicDataKey = "qinglan-public-market-v1";
  const readingsKey = "qinglan-public-readings-v1";
  const listeners = new Set();
  const saved = readSetting(publicDataKey, null);
  const cachedBrief = readBriefArchive(saved?.brief, Date.now());
  let state = {
    brief: mergeBriefArchives([published.brief, cachedBrief]),
    market: moreRecent(checkedMarket(published.snapshot), checkedMarket(saved?.market)),
    fx: readFx(saved?.fx, Date.now()),
    readings: readReadings(readSetting(readingsKey, null), Date.now()), readingsWarning: "",
    china: null, us: null, catalog: null, pricesLoading: false, pricesWarning: "",
    status: cachedBrief?.editions.length ? "cached" : "snapshot", loading: false, warning: "",
  };
  let pending = null;
  let lastRead = 0;
  let pricesPending = null;
  let pricesRead = 0;
  let chinaPending = null;
  let chinaRead = 0;

  function emit(patch) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(state);
  }

  async function snapshotFile(name, parse) {
    try {
      const version = "?minute=" + Math.floor(Date.now() / 60000);
      const data = await request(published.marketBase + name + ".json" + version);
      return parse(data, Date.now());
    } catch {
      return null;
    }
  }

  // The public property comparison needs the China radar even without a watchlist.
  async function refreshChina(force = false) {
    if (chinaPending) return chinaPending;
    if (!force && Date.now() - chinaRead < 300000) return state.china;
    chinaPending = snapshotFile("china-radar", readChinaRadar).then(china => {
      if (china) {
        chinaRead = Date.now();
        emit({ china: newerCheck(state.china, china) });
      }
      return china;
    }).finally(() => { chinaPending = null; });
    return chinaPending;
  }

  async function refreshPrices(force = false) {
    if (pricesPending) return pricesPending;
    if (!force && Date.now() - pricesRead < 1800000) return refreshChina();
    emit({ pricesLoading: true });
    pricesPending = Promise.all([
      refreshChina(force),
      snapshotFile("radar", readRadar),
      snapshotFile("catalog", (value, now) =>
        Array.isArray(value?.rows) && value.rows.length && Date.parse(value.checkedAt) <= now + 60000 ? value : null),
    ]).then(([china, us, catalog]) => {
      pricesRead = Date.now();
      emit({
        us: newerCheck(state.us, us),
        catalog: newerCheck(state.catalog, catalog), pricesLoading: false,
        pricesWarning: china && us && catalog ? "" : "部分自选行情暂未更新，按可核对的交易日计算。",
      });
    }).finally(() => { pricesPending = null; });
    return pricesPending;
  }

  async function refresh(force = false) {
    if (pending) return pending;
    if (!force && Date.now() - lastRead < 60000) return;
    emit({ loading: true });
    pending = (async () => {
      const [brief, market, fx, readings] = await Promise.all([
        snapshotFile("brief", readBriefArchive),
        snapshotFile("market", checkedMarket),
        snapshotFile("fx-history", readFx),
        snapshotFile("readings", readReadings),
      ]);
      const warning = !brief?.editions.length && !market ? "暂未连上青览行情，当前保留最近可用的有日期数据。"
        : !brief?.editions.length ? "晨报暂未更新，当前保留上一次内容。" : !market ? "行情快照暂未更新。" : "";
      lastRead = Date.now();
      const next = {
        brief: mergeBriefArchives([state.brief, brief]), market: moreRecent(state.market, market),
        fx: newerCheck(state.fx, fx), readings: newerCheck(state.readings, readings),
        readingsWarning: readings ? "" : "研究资料暂未同步，已缓存的资料仍可阅读。",
        loading: false, status: brief?.editions.length ? "published" : state.status, warning,
      };
      if (brief?.editions.length || market || fx) {
        writeSetting(publicDataKey, { brief: next.brief, market: next.market, fx: next.fx });
      }
      if (readings) writeSetting(readingsKey, next.readings);
      emit(next);
    })().finally(() => { pending = null; });
    return pending;
  }

  return {
    refresh, refreshChina, refreshPrices, snapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
  };
}

module.exports = { createMarketStore, positionPrices };
