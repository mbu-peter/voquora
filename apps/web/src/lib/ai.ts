import { request } from "@/lib/auth";

export interface AiStatus {
  configured: boolean;
  provider: string;
  model: string;
}

export interface AiInsightItem {
  title: string;
  detail: string;
  evidence_ids: string[];
  priority?: "high" | "medium" | "low";
}

export interface AiSignalStatistics {
  total_signals: number;
  sentiment: { positive: number; neutral: number; negative: number };
  sentiment_percentages: { positive: number; neutral: number; negative: number };
  sources: { source: string; count: number; percentage: number }[];
  negative_themes: { theme: string; mentions: number }[];
  positive_themes: { theme: string; mentions: number }[];
}

export interface AiInsights {
  summary: string;
  insights: AiInsightItem[];
  recommendations: AiInsightItem[];
  statistics: AiSignalStatistics;
  evidence: Record<string, { source: string; text: string }>;
  signal_count: number;
  period_days: number;
  provider: string;
  model: string;
}

export function getAiStatus() {
  return request<AiStatus>("/ai/status");
}

export function generateAiInsights(days: number) {
  return request<AiInsights>(`/ai/insights?days=${days}`, { method: "POST" });
}
