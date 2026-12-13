"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

type Source = { title: string; url: string };
type ResearchResult = {
  content: string;
  grounding: { retrievedAt: string; sources: Source[] } | null;
};

function renderCitations(text: string, sources: Source[]) {
  return text.split(/(\[\d+\])/g).map((part, index) => {
    const match = /^\[(\d+)\]$/.exec(part);
    const source = match ? sources[Number(match[1]) - 1] : undefined;
    return source ? (
      <a key={`${index}-${source.url}`} href={source.url} target="_blank" rel="noreferrer">
        {part}
      </a>
    ) : part;
  });
}

export default function MarketResearchWorkspace() {
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState("financial news");
  const [result, setResult] = useState<ResearchResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const subject = query.trim();
    if (subject.length < 2) {
      setError("Enter a company, asset, country, or topic to research.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);
    try {
      const message =
        `Research the latest ${focus} related to: ${subject}. ` +
        "Summarize recent, source-supported developments, include dates when available, " +
        "distinguish confirmed facts from commentary, and do not invent prices or events.";
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = (await response.json()) as {
        messages?: ResearchResult[];
        error?: string;
      };
      if (!response.ok || !data.messages?.[1]) {
        throw new Error(data.error || "Research could not be completed.");
      }
      setResult(data.messages[1]);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "Research could not be completed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="research-layout">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Search current sources</h2>
            <p>Gemini Search-grounded responses with source links and retrieval time.</p>
          </div>
          <span className="soft-tag">GROUNDED SEARCH</span>
        </div>
        <form className="research-form" onSubmit={search}>
          <label>
            Research focus
            <select value={focus} onChange={(event) => setFocus(event.target.value)}>
              <option value="financial news">Financial news</option>
              <option value="economic announcements">Economic announcements</option>
              <option value="company updates">Company updates</option>
              <option value="crypto project news">Crypto project news</option>
            </select>
          </label>
          <label>
            Topic
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={300}
              placeholder="e.g. Federal Reserve, gold, AAPL"
            />
          </label>
          <button className="primary-button" type="submit" disabled={loading}>
            <Search size={15} />{loading ? "Searching..." : "Search"}
          </button>
        </form>
        <p className="muted-text research-disclaimer">
          Search-grounded research can be unavailable if your Google AI project quota is exhausted.
          Responses are informational, not investment advice or live price feeds.
        </p>
        {error && <div className="market-error" role="alert">{error}</div>}
      </section>

      {result && (
        <section className="panel research-result" aria-live="polite">
          <div className="panel-heading">
            <div><h2>Research summary</h2><p>AI-generated from sources retrieved for this search.</p></div>
            <Link href="/ai-analyst" className="soft-tag dashboard-link">Open AI Analyst</Link>
          </div>
          <p className="research-answer">{renderCitations(result.content, result.grounding?.sources ?? [])}</p>
          {result.grounding?.sources.length ? (
            <div className="research-sources">
              <strong>Sources</strong>
              <ol>
                {result.grounding.sources.map((source) => (
                  <li key={source.url}>
                    <a href={source.url} target="_blank" rel="noreferrer">{source.title || source.url}</a>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <p className="market-error">No verified source links were returned. Treat this response as unverified.</p>
          )}
          {result.grounding?.retrievedAt && (
            <time className="market-freshness" dateTime={result.grounding.retrievedAt}>
              Retrieved {new Date(result.grounding.retrievedAt).toISOString().replace("T", " ").slice(0, 19)} UTC
            </time>
          )}
        </section>
      )}
    </div>
  );
}
