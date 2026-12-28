"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, LoaderCircle, Sparkles } from "lucide-react";

import { generateAiInsights, getAiStatus, type AiInsights, type AiStatus } from "@/lib/ai";

const priorityStyle = {
  high: "bg-rose-50 text-rose-800",
  medium: "bg-amber-50 text-amber-800",
  low: "bg-stone-100 text-stone-600",
};

function providerName(provider: string) {
  if (provider === "groq") return "Groq";
  if (provider === "grok" || provider === "xai") return "xAI Grok";
  if (provider === "openai") return "OpenAI";
  return provider;
}

function StatCard({
  label,
  value,
  detail,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  detail: string;
  tone?: "neutral" | "positive" | "negative" | "muted";
}) {
  const toneClass =
    tone === "positive"
      ? "border-emerald-100 bg-emerald-50/70 text-emerald-800"
      : tone === "negative"
        ? "border-rose-100 bg-rose-50/70 text-rose-800"
        : tone === "muted"
          ? "border-[var(--border)] bg-white text-stone-600"
          : "border-[var(--border)] bg-white text-[var(--foreground)]";
  return (
    <div className={`rounded-xl border p-3 ${toneClass}`}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] opacity-75">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 text-[10px] opacity-75">{detail}</p>
    </div>
  );
}

function EvidenceChips({
  ids,
  evidence,
}: {
  ids: string[];
  evidence: AiInsights["evidence"];
}) {
  if (ids.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {ids.map((id) => (
        <span
          key={id}
          title={evidence[id]?.text}
          className="rounded-full bg-[var(--subtle)] px-2 py-0.5 text-[10px] text-[var(--muted)]"
        >
          {id} · {evidence[id]?.source}
        </span>
      ))}
    </div>
  );
}

export function AiInsightsPanel({ days }: { days: number }) {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [result, setResult] = useState<AiInsights | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getAiStatus()
      .then((next) => { if (alive) setStatus(next); })
      .catch((e) => { if (alive) setError((e as Error).message); });
    return () => { alive = false; };
  }, []);

  async function generate() {
    setLoading(true);
    setError("");
    try {
      setResult(await generateAiInsights(days));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const stats = result?.statistics;
  const total = stats?.total_signals ?? 0;

  return (
    <section className="rounded-md border border-[var(--border)] bg-[var(--subtle)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]"><Sparkles size={13} /> Customer insights &amp; business improvements</p>
          <h2 className="mt-1.5 text-base font-semibold text-[var(--foreground)]">See what customers like, dislike and what to improve</h2>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Reads written feedback, survey answers, reviews and mentions from the selected period. Summarises sentiment and recurring themes, then gives practical directions for improving your business — not campaign ideas. Names, emails and phone numbers are redacted before sending. Every point cites its source.</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => void generate()}
            disabled={loading || !status?.configured}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--foreground)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--foreground)] disabled:opacity-45"
          >
            {loading ? <LoaderCircle className="animate-spin" size={14} /> : <Sparkles size={14} />}{loading ? "Analyzing..." : result ? "Refresh analysis" : "Analyze feedback"}
          </button>
          {status && <span className="text-[10px] text-[var(--muted)]">{status.configured ? `${providerName(status.provider)} · ${status.model}` : "No AI provider configured"}</span>}
        </div>
      </div>

      {status && !status.configured && (
        <p className="mt-4 rounded-xl border border-dashed border-[var(--border)] bg-white/70 px-4 py-3 text-xs leading-5 text-[var(--muted)]">Add <code className="rounded bg-[var(--subtle)] px-1">LLM_PROVIDER</code>, <code className="rounded bg-[var(--subtle)] px-1">LLM_API_KEY</code> and <code className="rounded bg-[var(--subtle)] px-1">LLM_MODEL</code> to the server environment. Use <code className="rounded bg-[var(--subtle)] px-1">groq</code> for the free tier (or <code className="rounded bg-[var(--subtle)] px-1">grok</code> / <code className="rounded bg-[var(--subtle)] px-1">openai</code>); switching later needs no code change.</p>
      )}
      {error && <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-[var(--subtle)] px-4 py-3 text-xs leading-5 text-[var(--muted)]"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{error}</div>}

      {result && stats && (
        <div className="mt-5 space-y-5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <StatCard label="Signals analyzed" value={total} detail={`Last ${result.period_days} days`} />
            <StatCard label="Negative" value={`${stats.sentiment_percentages.negative}%`} detail={`${stats.sentiment.negative} of ${total} signals`} tone="negative" />
            <StatCard label="Neutral" value={`${stats.sentiment_percentages.neutral}%`} detail={`${stats.sentiment.neutral} of ${total} signals`} tone="muted" />
            <StatCard label="Positive" value={`${stats.sentiment_percentages.positive}%`} detail={`${stats.sentiment.positive} of ${total} signals`} tone="positive" />
          </div>
          {stats.sources.length > 0 && (
            <p className="text-[10px] leading-4 text-[var(--muted)]">
              Sources: {stats.sources.map((item) => `${item.source} (${item.count})`).join(" · ")}
            </p>
          )}
          {(stats.negative_themes.length > 0 || stats.positive_themes.length > 0) && (
            <div className="grid gap-3 md:grid-cols-2">
              {stats.negative_themes.length > 0 && (
                <div className="rounded-xl border border-rose-100 bg-white p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-rose-700">Words in negative feedback</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {stats.negative_themes.map((theme) => (
                      <span key={theme.theme} className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] text-rose-800">{theme.theme} × {theme.mentions}</span>
                    ))}
                  </div>
                </div>
              )}
              {stats.positive_themes.length > 0 && (
                <div className="rounded-xl border border-emerald-100 bg-white p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-emerald-700">Words in positive feedback</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {stats.positive_themes.map((theme) => (
                      <span key={theme.theme} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-800">{theme.theme} × {theme.mentions}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">What the feedback reveals</p>
            <p className="mt-1.5 text-sm leading-6 text-[var(--foreground)]">{result.summary}</p>
            <p className="mt-1 text-[10px] text-[var(--muted)]">Based on {result.signal_count} signal{result.signal_count === 1 ? "" : "s"} from the last {result.period_days} days · AI-generated, verify before acting.</p>
          </div>
          {result.insights.length > 0 && (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">Key findings from customers</p>
              <ul className="mt-2 grid gap-3 md:grid-cols-2">
                {result.insights.map((item, index) => (
                  <li key={`${item.title}-${index}`} className="rounded-xl border border-[var(--border)] bg-white p-4">
                    <p className="text-sm font-semibold text-[var(--foreground)]">{item.title}</p>
                    <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{item.detail}</p>
                    <EvidenceChips ids={item.evidence_ids} evidence={result.evidence} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.recommendations.length > 0 && (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">What to consider changing</p>
              <ol className="mt-2 space-y-2.5">
                {result.recommendations.map((item, index) => (
                  <li key={`${item.title}-${index}`} className="flex gap-3 rounded-xl border border-[var(--border)] bg-white p-4">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--border)] text-[11px] font-bold text-[var(--foreground)]">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[var(--foreground)]">{item.title}</p>
                        {item.priority && <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${priorityStyle[item.priority]}`}>{item.priority} priority</span>}
                      </div>
                      <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{item.detail}</p>
                      <EvidenceChips ids={item.evidence_ids} evidence={result.evidence} />
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
