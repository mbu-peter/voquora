import { request } from "@/lib/auth";

export type QuestionType =
  | "section" | "text" | "long_text" | "choice" | "multi"
  | "dropdown" | "rating" | "yes_no" | "number" | "date" | "range";

export interface Question {
  id: string;
  label: string;
  help: string;
  type: QuestionType;
  required: boolean;
  options: string[];
  scale?: number;
  show_if: { question: string; equals: string } | null;
}

export const colors = ["#29483d", "#1d4ed8", "#6d28d9", "#be123c", "#b45309", "#1f2937"];

export interface Branding {
  color: string;
  logo: string;
  thank_you: string;
}

export interface FormInput {
  kind: string;
  branding: Branding;
  project_id: number;
  title: string;
  description: string | null;
  questions: Question[];
}

export const hasOptions = (type: QuestionType) => ["choice", "multi", "dropdown", "range"].includes(type);

export function answersFor(q: Question) {
  if (q.type === "yes_no") return ["Yes", "No"];
  if (q.type === "rating") return Array.from({ length: q.scale ?? 5 }, (_, i) => String(i + 1));
  return hasOptions(q.type) ? q.options.filter(Boolean) : [];
}

export function newQuestion(type: QuestionType, label = "", extra: Partial<Question> = {}): Question {
  const id = Math.random().toString(36).slice(2, 10);
  return { id, label, help: "", type, required: type !== "section", options: [], show_if: null, ...extra };
}

export interface FormShareResult {
  id: number;
  connection_id: number;
  provider: string;
  connection_name: string;
  status: "pending" | "published" | "failed" | string;
  external_post_id: string | null;
  post_url: string | null;
  published_at: string | null;
  last_error: string | null;
}

export interface FormShareSummary {
  published: number;
  failed: number;
  results: {
    connection_id: number;
    status: string;
    post_url?: string | null;
    detail?: string;
  }[];
}

export interface Form {
  kind: string;
  responses?: number;
  branding: Branding | null;
  id: number;
  project_id: number;
  title: string;
  description: string | null;
  questions: Question[];
  status: "draft" | "published" | "closed";
  public_token: string;
  shares?: FormShareResult[];
}

export interface PublicForm {
  branding: Branding | null;
  title: string;
  description: string | null;
  questions: Question[];
  allow_anonymous: boolean;
}

const post = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });

export const listForms = () => request<Form[]>("/forms");

export const saveForm = (data: FormInput, id?: number) =>
  request<Form>(id ? `/forms/${id}` : "/forms", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(data),
  });

export const setFormStatus = (id: number, status: "published" | "closed") =>
  request<Form>(`/forms/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });

export const shareForm = (
  id: number,
  data: { connection_ids: number[]; message?: string },
) =>
  request<Form & { share_summary: FormShareSummary }>(`/forms/${id}/share`, {
    method: "POST",
    body: JSON.stringify(data),
  });

export const emailFormInvitations = (
  id: number,
  data: { recipients: string[]; message: string; confirms_permission: true },
) => request<{ queued: number }>(`/forms/${id}/email-invitations`, {
  method: "POST",
  body: JSON.stringify(data),
});

export const getPublicForm = (token: string) => request<PublicForm>(`/public/forms/${token}`);

export const submitFeedback = (token: string, data: unknown) =>
  request(`/public/forms/${token}/submissions`, post(data));
