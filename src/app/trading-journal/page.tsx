"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { BookOpen, Pencil, Plus, RotateCcw, Save, Trash2, X } from "lucide-react";
import PageHeader from "@/components/PageHeader";

type JournalEntry = {
  id: number;
  title: string;
  notes: string | null;
  symbol: string | null;
  direction: string | null;
  entryPrice: string | number | null;
  exitPrice: string | number | null;
  profitLoss: string | number | null;
  emotionalState: string | null;
  lessonsLearned: string | null;
  createdAt: string;
  updatedAt: string;
};

type JournalForm = {
  title: string;
  notes: string;
  symbol: string;
  direction: string;
  entryPrice: string;
  exitPrice: string;
  profitLoss: string;
  emotionalState: string;
  lessonsLearned: string;
};

const EMPTY_FORM: JournalForm = {
  title: "",
  notes: "",
  symbol: "",
  direction: "",
  entryPrice: "",
  exitPrice: "",
  profitLoss: "",
  emotionalState: "",
  lessonsLearned: "",
};

function formFromEntry(entry: JournalEntry): JournalForm {
  return {
    title: entry.title,
    notes: entry.notes ?? "",
    symbol: entry.symbol ?? "",
    direction: entry.direction ?? "",
    entryPrice: entry.entryPrice == null ? "" : String(entry.entryPrice),
    exitPrice: entry.exitPrice == null ? "" : String(entry.exitPrice),
    profitLoss: entry.profitLoss == null ? "" : String(entry.profitLoss),
    emotionalState: entry.emotionalState ?? "",
    lessonsLearned: entry.lessonsLearned ?? "",
  };
}

function optionalValue(value: string) {
  return value.trim() || null;
}

function formatPrice(value: string | number | null) {
  if (value == null || value === "") return "—";
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toLocaleString(undefined, { maximumFractionDigits: 8 }) : "—";
}

export default function TradingJournalPage() {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [form, setForm] = useState<JournalForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadEntries = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setError("");
    try {
      const response = await fetch("/api/trading-journal", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load your journal.");
      setEntries(result.entries);
    } catch (loadError) {
      setLoadError(loadError instanceof Error ? loadError.message : "Could not load your journal.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
  }

  function editEntry(entry: JournalEntry) {
    setForm(formFromEntry(entry));
    setEditingId(entry.id);
    setNotice("");
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");

    const body = {
      title: form.title.trim(),
      notes: optionalValue(form.notes),
      symbol: optionalValue(form.symbol)?.toUpperCase() ?? null,
      direction: optionalValue(form.direction),
      entryPrice: optionalValue(form.entryPrice),
      exitPrice: optionalValue(form.exitPrice),
      profitLoss: optionalValue(form.profitLoss),
      emotionalState: optionalValue(form.emotionalState),
      lessonsLearned: optionalValue(form.lessonsLearned),
    };

    try {
      const response = await fetch("/api/trading-journal", {
        method: editingId === null ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingId === null ? body : { ...body, id: editingId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save this journal entry.");
      if (editingId === null) {
        setEntries((current) => [result.entry, ...current]);
        setNotice("Journal entry saved.");
      } else {
        setEntries((current) =>
          current.map((entry) => (entry.id === editingId ? result.entry : entry)),
        );
        setNotice("Journal entry updated.");
      }
      resetForm();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this journal entry.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteEntry(id: number) {
    if (!window.confirm("Delete this journal entry? This cannot be undone.")) return;
    setDeletingId(id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/trading-journal?id=${id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not delete this journal entry.");
      setEntries((current) => current.filter((entry) => entry.id !== id));
      if (editingId === id) resetForm();
      setNotice("Journal entry deleted.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete this entry.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Trading Journal"
        subtitle="Record your trade decisions, mindset, and lessons learned."
      />
      <div className="content-grid">
        <section className="panel wide-panel">
          <div className="panel-heading">
            <div>
              <h2>{editingId === null ? "New journal entry" : "Edit journal entry"}</h2>
              <p>Capture the reasoning behind your practice or trading decisions.</p>
            </div>
            <span className="soft-tag">PRIVATE JOURNAL</span>
          </div>

          {error && <div className="market-error" role="alert">{error}</div>}
          {notice && <p className="market-state" role="status">{notice}</p>}

          <form onSubmit={submitForm}>
            <div className="form-grid">
              <label>
                Title *
                <input
                  required
                  maxLength={191}
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                  placeholder="e.g. EUR/USD breakout review"
                />
              </label>
              <label>
                Symbol
                <input
                  maxLength={32}
                  value={form.symbol}
                  onChange={(event) => setForm({ ...form, symbol: event.target.value })}
                  placeholder="e.g. EURUSD"
                />
              </label>
              <label>
                Direction
                <select
                  className="mt-2 block w-full rounded-lg border border-[var(--line)] bg-[var(--input)] p-[11px] text-[var(--text)]"
                  value={form.direction}
                  onChange={(event) => setForm({ ...form, direction: event.target.value })}
                >
                  <option value="">Not specified</option>
                  <option value="Long">Long</option>
                  <option value="Short">Short</option>
                  <option value="Flat">Flat / no trade</option>
                </select>
              </label>
              <label>
                Entry price
                <input
                  inputMode="decimal"
                  value={form.entryPrice}
                  onChange={(event) => setForm({ ...form, entryPrice: event.target.value })}
                  placeholder="Optional"
                />
              </label>
              <label>
                Exit price
                <input
                  inputMode="decimal"
                  value={form.exitPrice}
                  onChange={(event) => setForm({ ...form, exitPrice: event.target.value })}
                  placeholder="Optional"
                />
              </label>
              <label>
                Profit / loss
                <input
                  inputMode="decimal"
                  value={form.profitLoss}
                  onChange={(event) => setForm({ ...form, profitLoss: event.target.value })}
                  placeholder="Optional"
                />
              </label>
              <label>
                Emotional state
                <select
                  className="mt-2 block w-full rounded-lg border border-[var(--line)] bg-[var(--input)] p-[11px] text-[var(--text)]"
                  value={form.emotionalState}
                  onChange={(event) => setForm({ ...form, emotionalState: event.target.value })}
                >
                  <option value="">Not specified</option>
                  <option value="Confident">Confident</option>
                  <option value="Calm">Calm</option>
                  <option value="Anxious">Anxious</option>
                  <option value="Fearful">Fearful</option>
                  <option value="Greedy">Greedy</option>
                  <option value="Frustrated">Frustrated</option>
                  <option value="Neutral">Neutral</option>
                </select>
              </label>
            </div>
            <label className="block text-[11px] text-[var(--muted)]">
              Notes
              <textarea
                maxLength={65535}
                rows={4}
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                placeholder="What was the setup and why did you take or skip the trade?"
                className="mt-2 block w-full resize-y rounded-lg border border-[var(--line)] bg-[var(--input)] p-3 text-[13px] leading-relaxed text-[var(--text)] outline-none focus:border-[var(--blue)]"
              />
            </label>
            <label className="mt-4 block text-[11px] text-[var(--muted)]">
              Lessons learned
              <textarea
                maxLength={65535}
                rows={3}
                value={form.lessonsLearned}
                onChange={(event) => setForm({ ...form, lessonsLearned: event.target.value })}
                placeholder="What will you repeat or change next time?"
                className="mt-2 block w-full resize-y rounded-lg border border-[var(--line)] bg-[var(--input)] p-3 text-[13px] leading-relaxed text-[var(--text)] outline-none focus:border-[var(--blue)]"
              />
            </label>
            <div className="mt-5 flex flex-wrap gap-2">
              <button className="primary-button inline-flex items-center gap-2" disabled={saving}>
                <Save size={14} />
                {saving ? "Saving…" : editingId === null ? "Save entry" : "Update entry"}
              </button>
              {editingId !== null && (
                <button
                  className="secondary-button inline-flex items-center gap-2"
                  type="button"
                  onClick={resetForm}
                  disabled={saving}
                >
                  <X size={14} /> Cancel edit
                </button>
              )}
            </div>
          </form>
        </section>

        <aside className="panel side-panel">
          <h3>Journal reminders</h3>
          <p className="muted-text">
            Focus on the quality of your process, not only the outcome of a trade.
          </p>
          <ul className="simple-list">
            <li>Write down your reasoning while it is fresh.</li>
            <li>Review your emotional state as well as the setup.</li>
            <li>Look for repeatable lessons over time.</li>
          </ul>
          <div className="notice">
            <BookOpen size={15} />
            <span>Your entries are private to your signed-in account. This journal stores text and trade details only; it does not support image uploads.</span>
          </div>
        </aside>
      </div>

      <section className="panel mt-4">
        <div className="panel-heading">
          <div>
            <h2>Your entries</h2>
            <p>{entries.length} {entries.length === 1 ? "entry" : "entries"}</p>
          </div>
          <button
            type="button"
            className="secondary-button inline-flex items-center gap-2"
            onClick={() => void loadEntries()}
            disabled={loading}
          >
            <RotateCcw size={14} /> Refresh
          </button>
        </div>

        {loading ? (
          <p className="market-state" role="status">Loading your journal entries…</p>
        ) : loadError ? (
          <div className="market-error" role="alert">
            {loadError}{" "}
            <button type="button" className="underline" onClick={() => void loadEntries()}>
              Try again
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="ai-chat-empty min-h-0 py-10">
            <div className="ai-chat-empty-icon"><Plus size={20} /></div>
            <h2>No journal entries yet</h2>
            <p>Save your first entry above to begin reviewing your decisions and progress.</p>
          </div>
        ) : (
          <div className="grid gap-3">
            {entries.map((entry) => (
              <article key={entry.id} className="rounded-xl border border-[var(--line)] bg-[var(--panel2)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="m-0 text-[14px] font-bold">{entry.title}</h3>
                    <p className="mt-1 text-[10px] text-[var(--muted)]">
                      {new Date(entry.createdAt).toLocaleString()}
                      {entry.symbol ? ` · ${entry.symbol}` : ""}
                      {entry.direction ? ` · ${entry.direction}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="secondary-button inline-flex items-center gap-1.5"
                      onClick={() => editEntry(entry)}
                      aria-label={`Edit ${entry.title}`}
                    >
                      <Pencil size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      className="secondary-button inline-flex items-center gap-1.5"
                      onClick={() => void deleteEntry(entry.id)}
                      disabled={deletingId === entry.id}
                      aria-label={`Delete ${entry.title}`}
                    >
                      <Trash2 size={13} /> {deletingId === entry.id ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </div>
                {(entry.entryPrice != null || entry.exitPrice != null || entry.profitLoss != null) && (
                  <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[11px]">
                    <span><span className="text-[var(--muted)]">Entry </span>{formatPrice(entry.entryPrice)}</span>
                    <span><span className="text-[var(--muted)]">Exit </span>{formatPrice(entry.exitPrice)}</span>
                    {entry.profitLoss != null && (
                      <span className={Number(entry.profitLoss) >= 0 ? "positive" : "negative"}>
                        <span className="text-[var(--muted)]">P/L </span>{formatPrice(entry.profitLoss)}
                      </span>
                    )}
                    {entry.emotionalState && (
                      <span><span className="text-[var(--muted)]">Mindset </span>{entry.emotionalState}</span>
                    )}
                  </div>
                )}
                {entry.notes && <p className="mt-3 whitespace-pre-wrap text-[12px] leading-relaxed">{entry.notes}</p>}
                {entry.lessonsLearned && (
                  <p className="mt-3 border-t border-[var(--line)] pt-3 text-[12px] leading-relaxed">
                    <strong className="text-[var(--muted)]">Lesson: </strong>{entry.lessonsLearned}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
