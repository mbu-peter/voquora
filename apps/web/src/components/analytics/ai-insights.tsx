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

  return (
    <section className="rounded-2xl border border-[#dfe6dd] bg-[#f7faf6] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-[#6f8173]"><Sparkles size={13} /> AI insights &amp; recommendations</p>
          <h2 className="mt-1.5 text-base font-semibold text-[#28332b]">Turn recent customer voices into clear next steps</h2>
          <p className="mt-1 text-xs leading-5 text-[#7b857c]">Uses written feedback, survey answers and reputation mentions from the selected period. Names, emails and phone numbers are redacted before sending. Every insight cites its sources.</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => void generate()}
            disabled={loading || !status?.configured}
            className="inline-flex items-center gap-2 rounded-xl bg-[#29483d] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#203a31] disabled:opacity-45"
          >
            {loading ? <LoaderCircle className="animate-spin" size={14} /> : <Sparkles size={14} />}{loading ? "Analyzing..." : result ? "Refresh insights" : "Generate insights"}
          </button>
          {status && <span className="text-[10px] text-[#8a9189]">{status.configured ? `${providerName(status.provider)} · ${status.model}` : "No AI provider configured"}</span>}
        </div>
      </div>

      {status && !status.configured && (
        <p className="mt-4 rounded-xl border border-dashed border-[#cfdacb] bg-white/70 px-4 py-3 text-xs leading-5 text-[#6f7c71]">Add <code className="rounded bg-[#eef3ec] px-1">LLM_PROVIDER</code>, <code className="rounded bg-[#eef3ec] px-1">LLM_API_KEY</code> and <code className="rounded bg-[#eef3ec] px-1">LLM_MODEL</code> to the server environment. Use <code className="rounded bg-[#eef3ec] px-1">groq</code> for the free tier (or <code className="rounded bg-[#eef3ec] px-1">grok</code> / <code className="rounded bg-[#eef3ec] px-1">openai</code>); switching later needs no code change.</p>
      )}
      {error && <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-[#fff4f1] px-4 py-3 text-xs leading-5 text-[#9d4638]"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{error}</div>}

      {result && (
        <div className="mt-5 space-y-5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8a968c]">What the voices say</p>
            <p className="mt-1.5 text-sm leading-6 text-[#334138]">{result.summary}</p>
            <p className="mt-1 text-[10px] text-[#9aa198]">Based on {result.signal_count} signal{result.signal_count === 1 ? "" : "s"} from the last {result.period_days} days · AI-generated, verify before acting.</p>
          </div>
          {result.insights.length > 0 && (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8a968c]">Insights</p>
              <ul className="mt-2 grid gap-3 md:grid-cols-2">
                {result.insights.map((item) => (
                  <li key={item.title} className="rounded-xl border border-[#e6ece3] bg-white p-4">
                    <p className="text-sm font-semibold text-[#2f3d34]">{item.title}</p>
                    <p className="mt-1 text-xs leading-5 text-[#68756b]">{item.detail}</p>
                    {item.evidence_ids.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{item.evidence_ids.map((id) => <span key={id} title={result.evidence[id]?.text} className="rounded-full bg-[#f0f5ee] px-2 py-0.5 text-[10px] text-[#617467]">{id} · {result.evidence[id]?.source}</span>)}</div>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.recommendations.length > 0 && (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8a968c]">Recommended actions</p>
              <ol className="mt-2 space-y-2.5">
                {result.recommendations.map((item, index) => (
                  <li key={item.title} className="flex gap-3 rounded-xl border border-[#e6ece3] bg-white p-4">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#eaf1e7] text-[11px] font-bold text-[#3e5a48]">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[#2f3d34]">{item.title}</p>
                        {item.priority && <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${priorityStyle[item.priority]}`}>{item.priority} priority</span>}
                      </div>
                      <p className="mt-1 text-xs leading-5 text-[#68756b]">{item.detail}</p>
                      {item.evidence_ids.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{item.evidence_ids.map((id) => <span key={id} title={result.evidence[id]?.text} className="rounded-full bg-[#f0f5ee] px-2 py-0.5 text-[10px] text-[#617467]">{id} · {result.evidence[id]?.source}</span>)}</div>}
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
