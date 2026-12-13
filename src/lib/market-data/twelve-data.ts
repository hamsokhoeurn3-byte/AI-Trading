const TWELVE_DATA_BASE_URL = "https://api.twelvedata.com";
const QUOTE_CACHE_TTL_MS = 30_000;
const CANDLE_CACHE_TTL_MS = 5 * 60_000;
const CACHE_LIMIT = 100;

export const TWELVE_DATA_INTERVALS = [
  "1min",
  "5min",
  "15min",
  "30min",
  "45min",
  "1h",
  "2h",
  "4h",
  "8h",
  "1day",
  "1week",
  "1month",
] as const;

export type TwelveDataInterval = (typeof TWELVE_DATA_INTERVALS)[number];

export class TwelveDataError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "TwelveDataError";
  }
}

export type MarketQuote = {
  symbol: string;
  name: string | null;
  exchange: string | null;
  currency: string | null;
  price: number;
  change: number | null;
  percentChange: number | null;
  marketOpen: boolean | null;
  providerTimestamp: string | null;
  retrievedAt: string;
};

export type MarketCandle = {
  datetime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

export type MarketTimeSeries = {
  symbol: string;
  interval: TwelveDataInterval;
  exchangeTimezone: string | null;
  currency: string | null;
  retrievedAt: string;
  candles: MarketCandle[];
};

type CacheEntry<T> = {
  expiresAt: number;
  value: T;
};

const quoteCache = new Map<string, CacheEntry<MarketQuote>>();
const candleCache = new Map<string, CacheEntry<MarketTimeSeries>>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseNumber(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readCache<T>(cache: Map<string, CacheEntry<T>>, key: string) {
  const entry = cache.get(key);
  if (!entry) {
    return undefined;
  }

  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }

  return entry.value;
}

function writeCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttl: number) {
  if (!cache.has(key) && cache.size >= CACHE_LIMIT) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }

  cache.set(key, { value, expiresAt: Date.now() + ttl });
}

async function requestTwelveData(endpoint: string, params: Record<string, string>) {
  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!apiKey) {
    throw new TwelveDataError(
      "Market data is not configured. Add TWELVE_DATA_API_KEY to .env.local.",
      503,
    );
  }

  const url = new URL(`${TWELVE_DATA_BASE_URL}/${endpoint}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  url.searchParams.set("apikey", apiKey);

  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new TwelveDataError("Twelve Data did not respond before the request timed out.", 504);
    }

    throw new TwelveDataError("Could not reach Twelve Data. Check the connection and try again.", 502);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new TwelveDataError("Twelve Data returned an unreadable response.", 502);
  }

  const providerMessage = isRecord(payload) && typeof payload.message === "string"
    ? payload.message
    : "";
  const providerCode = isRecord(payload) ? String(payload.code ?? "") : "";
  const providerReturnedError = isRecord(payload) && payload.status === "error";

  if (!response.ok || providerReturnedError) {
    if (
      response.status === 429 ||
      providerCode === "429" ||
      /rate limit|credits? limit|run out of credits/i.test(providerMessage)
    ) {
      throw new TwelveDataError("Twelve Data rate limit reached. Wait before refreshing.", 429);
    }

    if (
      response.status === 401 ||
      response.status === 403 ||
      /api.?key|unauthorized|authentication/i.test(providerMessage)
    ) {
      throw new TwelveDataError(
        "Twelve Data rejected the API key or this plan does not allow the request.",
        502,
      );
    }

    if (response.status === 400 || providerReturnedError) {
      throw new TwelveDataError(
        "Twelve Data could not return this instrument. Check the symbol and plan coverage.",
        422,
      );
    }

    throw new TwelveDataError("Twelve Data is temporarily unavailable.", 502);
  }

  return payload;
}

function timestampToIso(value: unknown) {
  const timestamp = parseNumber(value);
  if (timestamp === null) {
    return null;
  }

  const date = new Date(timestamp * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export async function getMarketQuote(symbol: string): Promise<MarketQuote> {
  const cacheKey = symbol.toUpperCase();
  const cached = readCache(quoteCache, cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await requestTwelveData("quote", { symbol });
  if (!isRecord(payload)) {
    throw new TwelveDataError("Twelve Data returned an invalid quote.", 502);
  }

  const price = parseNumber(payload.close);
  if (price === null) {
    throw new TwelveDataError("Twelve Data did not return a valid price for this instrument.", 422);
  }

  const quote: MarketQuote = {
    symbol: parseString(payload.symbol) ?? symbol,
    name: parseString(payload.name),
    exchange: parseString(payload.exchange),
    currency: parseString(payload.currency),
    price,
    change: parseNumber(payload.change),
    percentChange: parseNumber(payload.percent_change),
    marketOpen: typeof payload.is_market_open === "boolean" ? payload.is_market_open : null,
    providerTimestamp:
      timestampToIso(payload.last_quote_at) ?? timestampToIso(payload.timestamp),
    retrievedAt: new Date().toISOString(),
  };

  writeCache(quoteCache, cacheKey, quote, QUOTE_CACHE_TTL_MS);
  return quote;
}

export async function getMarketTimeSeries(
  symbol: string,
  interval: TwelveDataInterval,
  outputsize: number,
): Promise<MarketTimeSeries> {
  const cacheKey = `${symbol.toUpperCase()}|${interval}|${outputsize}`;
  const cached = readCache(candleCache, cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await requestTwelveData("time_series", {
    symbol,
    interval,
    outputsize: String(outputsize),
    order: "asc",
    timezone: "UTC",
  });

  if (!isRecord(payload) || !Array.isArray(payload.values)) {
    throw new TwelveDataError("Twelve Data returned an invalid time series.", 502);
  }

  const candles = payload.values.flatMap((item) => {
    if (!isRecord(item)) {
      return [];
    }

    const datetime = parseString(item.datetime);
    const open = parseNumber(item.open);
    const high = parseNumber(item.high);
    const low = parseNumber(item.low);
    const close = parseNumber(item.close);
    if (!datetime || open === null || high === null || low === null || close === null) {
      return [];
    }

    return [{
      datetime,
      open,
      high,
      low,
      close,
      volume: parseNumber(item.volume),
    }];
  });

  if (candles.length === 0) {
    throw new TwelveDataError("Twelve Data returned no valid candles for this instrument.", 422);
  }

  const meta = isRecord(payload.meta) ? payload.meta : {};
  const series: MarketTimeSeries = {
    symbol: parseString(meta.symbol) ?? symbol,
    interval,
    exchangeTimezone: parseString(meta.exchange_timezone),
    currency: parseString(meta.currency),
    retrievedAt: new Date().toISOString(),
    candles,
  };

  writeCache(candleCache, cacheKey, series, CANDLE_CACHE_TTL_MS);
  return series;
}
