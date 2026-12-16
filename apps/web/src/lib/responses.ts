import { request } from "@/lib/auth";

export interface Answer {
  section?: string | null;
  question: string;
  type: string;
  scale?: number;
  answer: string | string[];
}

export interface FeedbackResponse {
  id: number;
  form_title: string;
  name: string | null;
  email: string | null;
  answers: Answer[];
  consent_publish: boolean;
  submitted_at: string;
}

export interface ResponsePage {
  total: number;
  publishable: number;
  items: FeedbackResponse[];
}

export const listResponses = (params: Record<string, string>) =>
  request<ResponsePage>(`/responses?${new URLSearchParams(params)}`);

const API = process.env.NEXT_PUBLIC_API_URL;

export async function deleteResponse(id: number) {
  const response = await fetch(`${API}/responses/${id}`, { method: "DELETE", credentials: "include" });
  if (!response.ok) throw new Error("Could not delete this response.");
}

export async function downloadResponses(filters: { q: string; form_id: string; consent: string }) {
  const params = new URLSearchParams({ q: filters.q, consent: filters.consent });
  if (filters.form_id) params.set("form_id", filters.form_id);
  const response = await fetch(`${API}/responses/export?${params}`, { credentials: "include" });
  if (!response.ok) throw new Error("Could not export responses.");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = "responses.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}
