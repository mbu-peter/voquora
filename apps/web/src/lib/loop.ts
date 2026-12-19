import { request } from "@/lib/auth";

export interface Signal {
  id: number;
  source: "form" | "lead" | "mention";
  label: string;
  text: string;
  rating_pct: number | null;
  happened_at: string;
  sentiment: "positive" | "neutral" | "negative" | "mixed" | null;
  score: number | null;
  themes: string[] | null;
  urgency: number;
  intent: string | null;
  language: string | null;
  method: "rules" | "llm" | null;
  status: "new" | "reviewed" | "actioned";
}

export interface SignalPage {
  total: number;
  counts: { all: number; negative: number; urgent: number; new: number; leads: number };
  items: Signal[];
}

export interface Action {
  id: number;
  title: string;
  detail: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "todo" | "doing" | "done" | "dismissed";
  owner_id: number | null;
  due_date: string | null;
  origin: "manual" | "rule" | "insight";
  outcome: string;
  evidence: { id: number; text: string; label: string; sentiment: string | null }[];
}

export interface Member {
  user_id: number;
  name: string;
  email: string;
  role: string;
}

export interface PipelineStatus {
  ai: { configured: boolean; provider: string; model: string };
  email_configured: boolean;
  waiting: number;
  by_rules: number;
  by_ai: number;
  email: Record<string, number>;
  last_run: string | null;
}

const send = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

export const listSignals = (params: Record<string, string>) => request<SignalPage>(`/signals?${new URLSearchParams(params)}`);
export const markSignal = (id: number, status: Signal["status"]) => request<Signal>(`/signals/${id}`, send("PATCH", { status }));
export const listActions = () => request<Action[]>("/actions");
export const createAction = (data: Omit<Partial<Action>, "evidence"> & { evidence?: number[] }) => request<Action>("/actions", send("POST", data));
export const patchAction = (id: number, data: Partial<Action>) => request<Action>(`/actions/${id}`, send("PATCH", data));
export const listTeam = () => request<Member[]>("/team");
export const pipelineStatus = () => request<PipelineStatus>("/pipeline/status");
export const runPipeline = () => request<unknown>("/pipeline/run", { method: "POST" });
