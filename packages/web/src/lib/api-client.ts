/**
 * ZenAgent API Client
 *
 * Thin HTTP client for communicating with the backend API server
 * (api.zenagent.dev / localhost:3001 in development).
 *
 * Design decisions:
 * - Uses the native Fetch API (available in Node.js 18+ and all modern browsers).
 * - Bearer token is injected via `getToken` callback, allowing Clerk session
 *   tokens to be passed in TASK-010 without coupling this module to Clerk.
 * - All methods return typed responses via generic type parameters.
 * - Errors throw `ApiError` with HTTP status and message — never swallowed.
 */

const DEFAULT_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// ---------------------------------------------------------------------------
// Client configuration
// ---------------------------------------------------------------------------

export interface ApiClientConfig {
  baseUrl?: string;
  /** Returns the current auth token, or null if unauthenticated. */
  getToken?: () => Promise<string | null> | string | null;
}

// ---------------------------------------------------------------------------
// Core client
// ---------------------------------------------------------------------------

export class ApiClient {
  private readonly baseUrl: string;
  private readonly getToken: () => Promise<string | null> | string | null;

  constructor(config: ApiClientConfig = {}) {
    this.baseUrl = config.baseUrl ?? DEFAULT_BASE_URL;
    this.getToken = config.getToken ?? (() => null);
  }

  private async buildHeaders(extra?: HeadersInit): Promise<Headers> {
    const headers = new Headers({
      "Content-Type": "application/json",
      Accept: "application/json",
      ...extra,
    });

    const token = await this.getToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    return headers;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers = await this.buildHeaders();

    const response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      let errorBody: unknown;
      try {
        errorBody = await response.json();
      } catch {
        errorBody = await response.text();
      }

      const message =
        typeof errorBody === "object" &&
        errorBody !== null &&
        "message" in errorBody
          ? String((errorBody as { message: unknown }).message)
          : `HTTP ${response.status} ${response.statusText}`;

      throw new ApiError(response.status, message, errorBody);
    }

    // 204 No Content — return undefined cast as T
    if (response.status === 204) {
      return undefined as T;
    }

    return response.json() as Promise<T>;
  }

  // Convenience methods

  get<T>(path: string): Promise<T> {
    return this.request<T>("GET", path);
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("POST", path, body);
  }

  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("PATCH", path, body);
  }

  put<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("PUT", path, body);
  }

  delete<T = void>(path: string): Promise<T> {
    return this.request<T>("DELETE", path);
  }
}

// ---------------------------------------------------------------------------
// Singleton client instance
// ---------------------------------------------------------------------------

/**
 * Default API client instance.
 *
 * For use in server components and server actions where a token is not
 * needed (or will be set by middleware). In client components using
 * TanStack Query, create a client with the Clerk session token:
 *
 *   import { useAuth } from "@clerk/nextjs";
 *   const { getToken } = useAuth();
 *   const client = new ApiClient({ getToken });
 */
export const apiClient = new ApiClient();

// ---------------------------------------------------------------------------
// Domain-specific helpers (stubs — to be expanded as API endpoints are built)
// ---------------------------------------------------------------------------

export const agentsApi = {
  list: () => apiClient.get("/api/agents"),
  get: (agentId: string) => apiClient.get(`/api/agents/${agentId}`),
  create: (data: unknown) => apiClient.post("/api/agents", data),
  update: (agentId: string, data: unknown) =>
    apiClient.patch(`/api/agents/${agentId}`, data),
  delete: (agentId: string) => apiClient.delete(`/api/agents/${agentId}`),
  deploy: (agentId: string) =>
    apiClient.post(`/api/agents/${agentId}/deploy`),
};

export const marketplaceApi = {
  list: (params?: Record<string, string>) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : "";
    return apiClient.get(`/api/marketplace/templates${query}`);
  },
  get: (templateId: string) =>
    apiClient.get(`/api/marketplace/templates/${templateId}`),
  install: (templateId: string) =>
    apiClient.post(`/api/marketplace/templates/${templateId}/install`),
};

export const analyticsApi = {
  overview: (params?: Record<string, string>) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : "";
    return apiClient.get(`/api/analytics${query}`);
  },
  conversations: (params?: Record<string, string>) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : "";
    return apiClient.get(`/api/analytics/conversations${query}`);
  },
};

export const workspaceApi = {
  get: () => apiClient.get("/api/workspace"),
  update: (data: unknown) => apiClient.patch("/api/workspace", data),
  members: () => apiClient.get("/api/workspace/members"),
  inviteMember: (data: unknown) =>
    apiClient.post("/api/workspace/members/invite", data),
  removeMember: (memberId: string) =>
    apiClient.delete(`/api/workspace/members/${memberId}`),
};

export const apiKeysApi = {
  list: () => apiClient.get("/api/workspace/api-keys"),
  create: (data: unknown) => apiClient.post("/api/workspace/api-keys", data),
  revoke: (keyId: string) =>
    apiClient.delete(`/api/workspace/api-keys/${keyId}`),
};
