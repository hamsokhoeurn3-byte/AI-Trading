"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Plus, X } from "lucide-react";

type Proposal = {
  id: number;
  symbol: string;
  direction: string;
  entryPrice: string;
  stopLoss: string;
  takeProfit: string;
  quantity: string | null;
  reasoning: string | null;
  status: string;
  createdAt: string;
};

type ProposalsResponse = { proposals?: Proposal[]; error?: string };

function price(value: string) {
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 10 });
}

export default function TradeApprovalWorkspace() {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadProposals = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/trade-approvals");
      const data = (await response.json()) as ProposalsResponse;
      if (!response.ok || !data.proposals) {
        throw new Error(data.error || "Could not load proposals.");
      }
      setProposals(data.proposals);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load proposals.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProposals();
  }, [loadProposals]);

  async function createProposal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form).entries());
    try {
      const response = await fetch("/api/trade-approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { proposal?: Proposal; error?: string };
      if (!response.ok || !data.proposal) {
        throw new Error(data.error || "Could not create proposal.");
      }
      form.reset();
      setNotice("Paper-trade proposal added for review.");
      await loadProposals();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not create proposal.");
    } finally {
      setSaving(false);
    }
  }

  async function reviewProposal(id: number, status: "APPROVED" | "REJECTED") {
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/trade-approvals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const data = (await response.json()) as { proposal?: Proposal; error?: string };
      if (!response.ok || !data.proposal) {
        throw new Error(data.error || "Could not update proposal.");
      }
      setProposals((current) => current.map((proposal) => proposal.id === id ? data.proposal! : proposal));
      setNotice(status === "APPROVED" ? "Proposal approved for paper review only." : "Proposal rejected.");
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "Could not update proposal.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="trade-approval-layout">
      <section className="panel">
        <div className="panel-heading">
          <div><h2>Create a paper-trade proposal</h2><p>Manual ideas only; approval never places an order.</p></div>
        </div>
        <form className="proposal-form" onSubmit={createProposal}>
          <label>Symbol<input name="symbol" required maxLength={32} placeholder="e.g. AAPL or EUR/USD" /></label>
          <label>Direction<select name="direction" defaultValue="LONG"><option value="LONG">Long</option><option value="SHORT">Short</option></select></label>
          <label>Entry price<input name="entryPrice" required inputMode="decimal" placeholder="100.00" /></label>
          <label>Stop loss<input name="stopLoss" required inputMode="decimal" placeholder="95.00" /></label>
          <label>Take profit<input name="takeProfit" required inputMode="decimal" placeholder="110.00" /></label>
          <label>Quantity (optional)<input name="quantity" inputMode="decimal" placeholder="1" /></label>
          <label className="proposal-reasoning">Reasoning<textarea name="reasoning" maxLength={2000} rows={3} placeholder="Why are you considering this setup?" /></label>
          <button className="primary-button" type="submit" disabled={saving}><Plus size={15} />{saving ? "Saving..." : "Add proposal"}</button>
        </form>
        {error && <p className="market-error" role="alert">{error}</p>}
        {notice && <p className="proposal-notice" role="status">{notice}</p>}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><h2>Proposal history</h2><p>Review and record the status of each paper-trade idea.</p></div>
          <button className="secondary-button" type="button" onClick={() => void loadProposals()} disabled={loading}>Refresh</button>
        </div>
        {loading ? <p className="market-state">Loading proposals…</p> : null}
        {!loading && proposals.length === 0 ? <p className="dashboard-empty">No proposals yet. Add a paper-trade idea above.</p> : null}
        <div className="proposal-list">
          {proposals.map((proposal) => (
            <article className="proposal-card" key={proposal.id}>
              <div className="proposal-card-heading">
                <div><strong>{proposal.symbol}</strong><span className={proposal.direction === "LONG" ? "positive" : "negative"}>{proposal.direction}</span></div>
                <span className={`proposal-status ${proposal.status.toLowerCase()}`}>{proposal.status}</span>
              </div>
              <dl className="proposal-prices">
                <div><dt>Entry</dt><dd>{price(proposal.entryPrice)}</dd></div>
                <div><dt>Stop</dt><dd>{price(proposal.stopLoss)}</dd></div>
                <div><dt>Target</dt><dd>{price(proposal.takeProfit)}</dd></div>
                {proposal.quantity && <div><dt>Quantity</dt><dd>{price(proposal.quantity)}</dd></div>}
              </dl>
              {proposal.reasoning && <p className="proposal-reasoning-text">{proposal.reasoning}</p>}
              <div className="proposal-card-footer">
                <time dateTime={proposal.createdAt}>{new Date(proposal.createdAt).toISOString().slice(0, 10)}</time>
                {proposal.status === "PENDING" && (
                  <div className="proposal-actions">
                    <button className="secondary-button" type="button" onClick={() => void reviewProposal(proposal.id, "APPROVED")} disabled={busyId === proposal.id}><Check size={14} />Approve</button>
                    <button className="secondary-button reject-button" type="button" onClick={() => void reviewProposal(proposal.id, "REJECTED")} disabled={busyId === proposal.id}><X size={14} />Reject</button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
