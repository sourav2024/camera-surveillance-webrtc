import type { Alert, AuthUser, Camera } from "./types.ts";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

const TOKEN_KEY = "vms_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}
export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error ?? `HTTP ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

interface AuthResponse {
  token: string;
  user: AuthUser;
}

export const api = {
  signup: (username: string, password: string) =>
    request<AuthResponse>("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  login: (username: string, password: string) =>
    request<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  listCameras: () => request<Camera[]>("/cameras"),
  createCamera: (input: Partial<Camera>) =>
    request<Camera>("/cameras", { method: "POST", body: JSON.stringify(input) }),
  updateCamera: (id: string, input: Partial<Camera>) =>
    request<Camera>(`/cameras/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  deleteCamera: (id: string) =>
    request<{ ok: boolean }>(`/cameras/${id}`, { method: "DELETE" }),
  startCamera: (id: string) =>
    request<Camera>(`/cameras/${id}/start`, { method: "POST" }),
  stopCamera: (id: string) =>
    request<Camera>(`/cameras/${id}/stop`, { method: "POST" }),

  listAlerts: (params: {
    cameraId?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") q.set(k, String(v));
    }
    return request<{
      alerts: Alert[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>(`/alerts?${q.toString()}`);
  },
};

export { ApiError };
