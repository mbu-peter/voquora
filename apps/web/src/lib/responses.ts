import { request } from "@/lib/auth";

export interface Answer {
  section?: string | null;
  question: string;
  type: string;
  scale?: number;
  answer: string | string[];
}

export type Mood = "happy" | "okay" | "unhappy" | "none";

export interface FeedbackResponse {
  id: number;
  form_title: string;
  name: string | null;
  email: string | null;
  answers: Answer[];
  consent_publish: boolean;
  submitted_at: string;
  mood: Mood;
  read: boolean;
}

export interface ResponsePage {
  total: number;
  publishable: number;
  unread: number;
  unhappy: number;
  items: FeedbackResponse[];
}

export const listResponses = (params: Record<string, string>) =>
  request<ResponsePage>(`/responses?${new URLSearchParams(params)}`);

export interface Group { key: string; label: string; count: number; unhappy: number; unread: number; score: number | null }
export interface Summary { total: number; questions: { question: string; type: string; answered: number; counts: [string, number][]; samples: string[] }[] }

export const listGroups = (by: string, params: Record<string, string>) => request<Group[]>(`/responses/groups?${new URLSearchParams({ ...params, by })}`);
export const summariseForm = (params: Record<string, string>) => request<Summary>(`/responses/summary?${new URLSearchParams(params)}`);
export const reviewResponses = (params: Record<string, string>, ids: number[] | null, read: boolean) =>
  request<{ changed: number }>(`/responses/review?${new URLSearchParams(params)}`, { method: "POST", body: JSON.stringify({ ids, read }) });

const API = process.env.NEXT_PUBLIC_API_URL;

export async function deleteResponse(id: number) {
  const response = await fetch(`${API}/responses/${id}`, { method: "DELETE", credentials: "include" });
  if (!response.ok) throw new Error("Could not delete this response.");
}

export async function downloadResponses(filters: Record<string, string>) {
  const params = new URLSearchParams(filters);
  const response = await fetch(`${API}/responses/export?${params}`, { credentials: "include" });
  if (!response.ok) throw new Error("Could not export responses.");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = "responses.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}
