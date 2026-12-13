"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RefreshCw, Search } from "lucide-react";
import PageHeader from "@/components/PageHeader";

type Quote = {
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

type Candle = {
  datetime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

type TimeSeries = {
  symbol: string;
  interval: string;
  exchangeTimezone: string | null;
  currency: string | null;
  retrievedAt: string;
  candles: Candle[];
};

type ApiError = {
  error?: string;
};

type WatchlistItem = {
  symbol: string;
  market: string;
  createdAt: string;
};

function formatPrice(value: number, currency: string | null) {
  return new Intl.NumberFormat(undefined, {
    style: currency ? "currency" : "decimal",
    currency: currency ?? undefined,
    maximumFractionDigits: 8,
  }).format(value);
}

function formatDate(value: string | null) {
  if (!value) {
    return "Not provided by Twelve Data";
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function MarketsPage() {
  const [symbolInput, setSymbolInput] = useState("EUR/USD");
  const [symbol, setSymbol] = useState("EUR/USD");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [interval, setInterval] = useState("1day");
  const [series, setSeries] = useState<TimeSeries | null>(null);
  const [seriesError, setSeriesError] = useState("");
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [watchlistError, setWatchlistError] = useState("");
  const [watchlistBusy, setWatchlistBusy] = useState(false);
  const [marketType, setMarketType] = useState("");

  const loadQuote = useCallback(async (requestedSymbol: string) => {
    setLoadingQuote(true);
    setQuoteError("");
    setQuote(null);

    try {
      const response = await fetch(
        `/api/markets/quote?symbol=${encodeURIComponent(requestedSymbol)}`,
        { cache: "no-store" },
      );
      const data: { quote?: Quote } & ApiError = await response.json();
      if (!response.ok || !data.quote) {
        throw new Error(data.error || "Could not load this quote.");
      }

      setQuote(data.quote);
    } catch (error) {
      setQuoteError(error instanceof Error ? error.message : "Could not load this quote.");
    } finally {
      setLoadingQuote(false);
    }
  }, []);

  useEffect(() => {
    void loadQuote(symbol);
  }, [loadQuote, symbol]);

  const loadWatchlist = useCallback(async () => {
    setWatchlistError("");

    try {
      const response = await fetch("/api/markets/watchlist", { cache: "no-store" });
      const data: { watchlist?: WatchlistItem[] } & ApiError = await response.json();
      if (!response.ok || !data.watchlist) {
        throw new Error(data.error || "Could not load your watchlist.");
      }

      setWatchlist(data.watchlist);
    } catch (error) {
      setWatchlistError(error instanceof Error ? error.message : "Could not load your watchlist.");
    }
  }, []);

  useEffect(() => {
    void loadWatchlist();
  }, [loadWatchlist]);

  async function submitSymbol(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextSymbol = symbolInput.trim().toUpperCase();
    if (!nextSymbol) {
      return;
    }

    if (nextSymbol === symbol) {
      await loadQuote(nextSymbol);
      return;
    }

    setSeries(null);
    setSeriesError("");
    setSymbol(nextSymbol);
  }

  async function loadTimeSeries() {
    setLoadingSeries(true);
    setSeriesError("");
    setSeries(null);

    try {
      const params = new URLSearchParams({
        symbol,
        interval,
        outputsize: "60",
      });
      const response = await fetch(`/api/markets/time-series?${params}`, {
        cache: "no-store",
      });
      const data: { series?: TimeSeries } & ApiError = await response.json();
      if (!response.ok || !data.series) {
        throw new Error(data.error || "Could not load historical data.");
      }

      setSeries(data.series);
    } catch (error) {
      setSeriesError(error instanceof Error ? error.message : "Could not load historical data.");
    } finally {
      setLoadingSeries(false);
    }
  }

  async function addToWatchlist() {
    if (!quote || watchlistBusy) {
      return;
    }

    setWatchlistBusy(true);
    setWatchlistError("");
    try {
      const response = await fetch("/api/markets/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: quote.symbol, market: marketType }),
      });
      const data: { item?: WatchlistItem } & ApiError = await response.json();
      if (!response.ok || !data.item) {
        throw new Error(data.error || "Could not save this watchlist item.");
      }

      await loadWatchlist();
    } catch (error) {
      setWatchlistError(error instanceof Error ? error.message : "Could not save this watchlist item.");
    } finally {
      setWatchlistBusy(false);
    }
  }

  async function removeFromWatchlist(itemSymbol: string) {
    if (watchlistBusy) {
      return;
    }

    setWatchlistBusy(true);
    setWatchlistError("");
    try {
      const response = await fetch(
        `/api/markets/watchlist?symbol=${encodeURIComponent(itemSymbol)}`,
        { method: "DELETE" },
      );
      const data: ApiError = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Could not remove this watchlist item.");
      }

      setWatchlist((current) => current.filter((item) => item.symbol !== itemSymbol));
    } catch (error) {
      setWatchlistError(error instanceof Error ? error.message : "Could not remove this watchlist item.");
    } finally {
      setWatchlistBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Markets"
        subtitle="Look up provider-sourced prices and historical candles."
      />
      <section className="panel market-workspace">
        <div className="panel-heading">
          <div>
            <h2>Market quote</h2>
            <p>Data availability and delays depend on your Twelve Data plan.</p>
          </div>
          <span className="soft-tag">TWELVE DATA</span>
        </div>

        <form className="market-symbol-form" onSubmit={submitSymbol}>
          <label htmlFor="market-symbol">Symbol</label>
          <input
            id="market-symbol"
            autoComplete="off"
            maxLength={32}
            onChange={(event) => setSymbolInput(event.target.value)}
            placeholder="EUR/USD, AAPL, BTC/USD"
            value={symbolInput}
          />
          <button className="primary-button" type="submit" disabled={loadingQuote}>
            <Search size={16} />
            Look up
          </button>
          <button
            className="icon-button market-refresh"
            type="button"
            aria-label="Refresh quote"
            disabled={loadingQuote}
            onClick={() => void loadQuote(symbol)}
          >
            <RefreshCw size={16} />
          </button>
        </form>

        {loadingQuote && <p className="market-state" role="status">Loading provider quote…</p>}
        {quoteError && <p className="market-error" role="alert">{quoteError}</p>}

        {quote && (
          <div className="market-quote-card">
            <div className="market-quote-heading">
              <div>
                <span>{quote.symbol}</span>
                <h3>{quote.name ?? quote.exchange ?? "Market instrument"}</h3>
              </div>
              {quote.marketOpen !== null && (
                <span className={`market-status ${quote.marketOpen ? "open" : "closed"}`}>
                  Market {quote.marketOpen ? "open" : "closed"}
                </span>
              )}
            </div>
            <strong className="market-price">{formatPrice(quote.price, quote.currency)}</strong>
            {quote.percentChange !== null && (
              <p className={quote.percentChange >= 0 ? "positive" : "negative"}>
                {quote.change === null ? "" : `${quote.change >= 0 ? "+" : ""}${formatPrice(quote.change, quote.currency)} · `}
                {quote.percentChange >= 0 ? "+" : ""}
                {quote.percentChange.toFixed(2)}%
              </p>
            )}
            <dl className="market-timestamps">
              <div>
                <dt>Provider quote time</dt>
                <dd>{formatDate(quote.providerTimestamp)}</dd>
              </div>
              <div>
                <dt>Retrieved at</dt>
                <dd>{formatDate(quote.retrievedAt)}</dd>
              </div>
              {quote.exchange && (
                <div>
                  <dt>Exchange</dt>
                  <dd>{quote.exchange}</dd>
                </div>
              )}
            </dl>
            <div className="market-watchlist-add">
              <label htmlFor="market-type">Market</label>
              <select
                id="market-type"
                value={marketType}
                onChange={(event) => setMarketType(event.target.value)}
              >
                <option value="">Select a market</option>
                <option>Forex</option>
                <option>Crypto</option>
                <option>Stocks</option>
                <option>Commodity</option>
              </select>
              <button
                className="secondary-button"
                type="button"
                disabled={watchlistBusy || !marketType}
                onClick={() => void addToWatchlist()}
              >
                {watchlistBusy ? "Saving…" : "Add to watchlist"}
              </button>
            </div>
          </div>
        )}

        {!quote && !quoteError && !loadingQuote && (
          <p className="market-state">No quote loaded.</p>
        )}
      </section>

      <section className="panel market-history-panel">
        <div className="panel-heading">
          <div>
            <h2>Historical candles</h2>
            <p>Load up to 60 provider candles; timestamps use the provider’s declared timezone.</p>
          </div>
        </div>
        <div className="market-history-controls">
          <label htmlFor="market-interval">Interval</label>
          <select
            id="market-interval"
            value={interval}
            onChange={(event) => setInterval(event.target.value)}
          >
            <option value="1min">1 minute</option>
            <option value="5min">5 minutes</option>
            <option value="15min">15 minutes</option>
            <option value="1h">1 hour</option>
            <option value="4h">4 hours</option>
            <option value="1day">1 day</option>
            <option value="1week">1 week</option>
          </select>
          <button
            className="primary-button"
            type="button"
            disabled={loadingSeries}
            onClick={() => void loadTimeSeries()}
          >
            {loadingSeries ? "Loading…" : "Load candles"}
          </button>
        </div>
        {seriesError && <p className="market-error" role="alert">{seriesError}</p>}
        {series && (
          <>
            <p className="market-freshness">
              {series.symbol} · {series.interval} · {series.exchangeTimezone ?? "Provider timezone unavailable"} · retrieved {formatDate(series.retrievedAt)}
            </p>
            <div className="market-candles-scroll">
              <table className="market-candles">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Open</th>
                    <th>High</th>
                    <th>Low</th>
                    <th>Close</th>
                    <th>Volume</th>
                  </tr>
                </thead>
                <tbody>
                  {[...series.candles].reverse().slice(0, 20).map((candle) => (
                    <tr key={candle.datetime}>
                      <td>{candle.datetime}</td>
                      <td>{formatPrice(candle.open, series.currency)}</td>
                      <td>{formatPrice(candle.high, series.currency)}</td>
                      <td>{formatPrice(candle.low, series.currency)}</td>
                      <td>{formatPrice(candle.close, series.currency)}</td>
                      <td>{candle.volume?.toLocaleString() ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="panel market-watchlist-panel">
        <div className="panel-heading">
          <div>
            <h2>Watchlist</h2>
            <p>Saved instruments are opened on demand; this avoids unnecessary provider requests.</p>
          </div>
        </div>
        {watchlistError && <p className="market-error" role="alert">{watchlistError}</p>}
        {watchlist.length ? (
          <ul className="market-watchlist">
            {watchlist.map((item) => (
              <li key={item.symbol}>
                <button
                  className="market-watchlist-symbol"
                  type="button"
                  onClick={() => {
                    setSymbolInput(item.symbol);
                    setSeries(null);
                    setSymbol(item.symbol);
                  }}
                >
                  <strong>{item.symbol}</strong>
                  <span>{item.market}</span>
                </button>
                <button
                  className="market-watchlist-remove"
                  type="button"
                  disabled={watchlistBusy}
                  onClick={() => void removeFromWatchlist(item.symbol)}
                  aria-label={`Remove ${item.symbol} from watchlist`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : !watchlistError ? (
          <p className="market-state">Your watchlist is empty.</p>
        ) : null}
      </section>
    </>
  );
}
