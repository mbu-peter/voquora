import { request } from "@/lib/auth";

export type QuestionType =
  | "section" | "text" | "long_text" | "choice" | "multi"
  | "dropdown" | "rating" | "yes_no" | "number" | "date";

export interface Question {
  id: string;
  label: string;
  help: string;
  type: QuestionType;
  required: boolean;
  options: string[];
  show_if: { question: string; equals: string } | null;
}

export interface FormInput {
  project_id: number;
  title: string;
  description: string | null;
  questions: Question[];
}

export const hasOptions = (type: QuestionType) => ["choice", "multi", "dropdown"].includes(type);

export function answersFor(q: Question) {
  if (q.type === "yes_no") return ["Yes", "No"];
  if (q.type === "rating") return ["1", "2", "3", "4", "5"];
  return hasOptions(q.type) ? q.options.filter(Boolean) : [];
}

export function newQuestion(type: QuestionType, label = "", extra: Partial<Question> = {}): Question {
  const id = Math.random().toString(36).slice(2, 10);
  return { id, label, help: "", type, required: type !== "section", options: [], show_if: null, ...extra };
}

export interface Form {
  id: number;
  project_id: number;
  title: string;
  description: string | null;
  questions: Question[];
  status: "draft" | "published" | "closed";
  public_token: string;
}

export interface PublicForm {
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

export const getPublicForm = (token: string) => request<PublicForm>(`/public/forms/${token}`);

export const submitFeedback = (token: string, data: unknown) =>
  request(`/public/forms/${token}/submissions`, post(data));
