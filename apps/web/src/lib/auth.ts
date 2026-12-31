const API_URL = process.env.NEXT_PUBLIC_API_URL;

export interface AuthUser {
  id: number;
  full_name: string;
  email: string;
  is_verified: boolean;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export async function request<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch {
    throw new Error("We couldn't reach the Voquora service. Check your connection and try again.");
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    // Backend/provider diagnostics belong in server logs. Show customers
    // actionable validation and permission messages, but keep infrastructure
    // failures and upstream provider responses generic.
    if (response.status >= 500) {
      throw new Error("Voquora is having trouble right now. Please try again shortly.");
    }
    const detail = Array.isArray(data.detail)
      ? data.detail[0]?.msg
      : data.detail;
    throw new Error(detail || "We couldn't complete that. Please try again.");
  }

  return data as T;
}

export function register(
  fullName: string,
  email: string,
  password: string,
  confirmPassword: string,
) {
  return request<AuthResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify({
      full_name: fullName,
      email,
      password,
      confirm_password: confirmPassword,
    }),
  });
}

export function login(email: string, password: string) {
  return request<AuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function googleLogin(credential: string) {
  return request<AuthResponse>("/auth/google", {
    method: "POST",
    body: JSON.stringify({ credential }),
  });
}

export function getCurrentUser() {
  return request<AuthUser>("/auth/me");
}

export function logout() {
  return request<{ message: string }>("/auth/logout", {
    method: "POST",
  });
}

export interface Workspace {
  id: number;
  name: string;
  slug: string;
  role: string;
}

export function getWorkspace() {
  return request<Workspace>("/workspace");
}
