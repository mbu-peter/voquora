import { request } from "@/lib/auth";

export interface Question {
  label: string;
  type: "text" | "rating" | "yes_no" | "choice";
  required: boolean;
  options: string[];
}

export interface Form {
  id: number;
  project_id: number;
  title: string;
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

export const createForm = (data: { project_id: number; title: string; questions: Question[] }) =>
  request<Form>("/forms", post(data));

export const setFormStatus = (id: number, status: "published" | "closed") =>
  request<Form>(`/forms/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });

export const getPublicForm = (token: string) => request<PublicForm>(`/public/forms/${token}`);

export const submitFeedback = (token: string, data: unknown) =>
  request(`/public/forms/${token}/submissions`, post(data));
