import { request } from "@/lib/auth";

export interface Signal {
  id: number;
  source: "form" | "lead" | "mention";
  source_id: number;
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

export interface Conditions {
  sentiment: string[];
  intent: string[];
  sources: string[];
  min_urgency: number;
  max_urgency: number;
  theme: string;
  max_rating: number | null;
}

export interface Step {
  type: "notify" | "email" | "create_action";
  roles: string[];
  priority: Action["priority"];
  due_hours: number;
  title: string;
}

export interface Rule {
  id: number;
  name: string;
  enabled: boolean;
  conditions: Conditions;
  actions: Step[];
}

export interface Impact {
  status: "no_theme" | "not_done" | "waiting" | "early" | "ready";
  theme?: string;
  note: string;
  before?: { mentions: number; total: number; rate: number };
  after?: { mentions: number; total: number; rate: number };
  change_pct?: number;
  verdict?: "improved" | "flat" | "worse";
}

export interface Answer {
  answer: string;
  method: "ai" | "data";
  window_days: number;
  note: string;
  cited: number[];
  follow_ups: string[];
  stats: { signals: number; unhappy_percent: number | null; urgent: number; top_themes: { theme: string; count: number; unhappy: number }[] };
  evidence: { id: number; label: string; text: string; sentiment: string | null; happened_at: string }[];
}

const send = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

export const listSignals = (params: Record<string, string>) => request<SignalPage>(`/signals?${new URLSearchParams(params)}`);
export const markSignal = (id: number, status: Signal["status"]) => request<Signal>(`/signals/${id}`, send("PATCH", { status }));
export const listActions = () => request<Action[]>("/actions");
export const createAction = (data: Omit<Partial<Action>, "evidence"> & { evidence?: number[] }) => request<Action>("/actions", send("POST", data));
export interface Plan {
  title: string;
  cause: string;
  cited: number[];
  steps: string[];
  question: string;
  summaries: Record<string, string>;
  method: "ai" | "manual";
  note: string;
  comments: { id: number; text: string; label: string }[];
}

export const suggestPlan = (evidence: number[], theme: string | null) => request<Plan>("/actions/suggest", send("POST", { evidence, theme }));
export const patchAction = (id: number, data: Partial<Action>) => request<Action>(`/actions/${id}`, send("PATCH", data));
export const emptyConditions: Conditions = { sentiment: [], intent: [], sources: [], min_urgency: 0, max_urgency: 3, theme: "", max_rating: null };

const stepDefaults: Omit<Step, "type"> = { roles: ["owner"], priority: "medium", due_hours: 48, title: "" };

// Rules created by the server store only the conditions they use.
export const listRules = () =>
  request<Rule[]>("/rules").then((rules) => rules.map((r) => ({ ...r, conditions: { ...emptyConditions, ...r.conditions }, actions: r.actions.map((a) => Object.assign({}, stepDefaults, a)) })));
export const saveRule = (rule: Omit<Rule, "id"> & { id?: number }) => request<Rule>(rule.id ? `/rules/${rule.id}` : "/rules", send(rule.id ? "PUT" : "POST", { name: rule.name, enabled: rule.enabled, conditions: rule.conditions, actions: rule.actions }));
export const deleteRule = (id: number) => request<null>(`/rules/${id}`, { method: "DELETE" });
export const previewRule = (conditions: Conditions) => request<{ matches: number; of: number; examples: { id: number; text: string }[] }>("/rules/preview", send("POST", { conditions }));
export const getImpact = (id: number) => request<Impact>(`/actions/${id}/impact`);
export const askVoquora = (question: string) => request<Answer>("/ask", send("POST", { question }));
export const getDigest = () => request<{ enabled: boolean; last_sent: string | null }>("/digest");
export const setDigest = (enabled: boolean) => request<{ enabled: boolean }>("/digest", send("PUT", { enabled }));
export const testDigest = () => request<{ queued_to: string; email_configured: boolean }>("/digest/test", { method: "POST" });
export const listTeam = () => request<Member[]>("/team");
export const pipelineStatus = () => request<PipelineStatus>("/pipeline/status");
export const runPipeline = () => request<unknown>("/pipeline/run", { method: "POST" });
