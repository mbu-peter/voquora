import { request } from "@/lib/auth";

export interface BusinessProfile {
  description: string;
  industry: string;
  audience: string;
  offerings: string;
  website: string;
  tone: string;
  keywords: string;
  avoid: string;
  complete: boolean;
}

export interface BusinessProfileInput {
  description: string;
  industry: string;
  audience: string;
  offerings: string;
  website: string;
  tone: string;
  keywords: string;
  avoid: string;
}

export function getBusinessProfile() {
  return request<BusinessProfile>("/workspace/profile");
}

export function updateBusinessProfile(data: BusinessProfileInput) {
  return request<BusinessProfile>("/workspace/profile", {
    method: "PUT",
    body: JSON.stringify(data),
  });
}
