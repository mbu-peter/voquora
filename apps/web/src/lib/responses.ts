import { request } from "@/lib/auth";

export interface Answer {
  section?: string | null;
  question: string;
  type: string;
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
