import type {
  FeedbackAction,
  IndexResult,
  MemoryQueryResponse,
  PaginatedJobs,
  RepositoryItem,
  ReviewJob,
  ReviewReport,
  ServiceHealth,
  UserProfile,
} from './types';

const TOKEN_KEY = 'cortex_access_token';
const API_BASE = '/api/v1';

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

let refreshInFlight: Promise<string | null> | null = null;

async function tryRefreshToken(): Promise<string | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  refreshInFlight = (async () => {
    try {
      const resp = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as { accessToken?: string };
      if (!data.accessToken) return null;
      setStoredToken(data.accessToken);
      return data.accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && retryOn401 && !path.startsWith('/auth/refresh')) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      return request<T>(path, init, false);
    }
    setStoredToken(null);
  }

  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      if (typeof obj.detail === 'string') message = obj.detail;
      else if (typeof obj.message === 'string') message = obj.message;
      else if (obj.error && typeof obj.error === 'object') {
        const errObj = obj.error as Record<string, unknown>;
        if (typeof errObj.message === 'string') message = errObj.message;
      } else if (typeof obj.error === 'string') {
        message = obj.error;
      }
    }
    throw new ApiError(message, response.status, data);
  }

  return data as T;
}

export const api = {
  getMe: async (): Promise<UserProfile> => {
    const res = await request<{ status: string; data: UserProfile }>('/auth/me');
    return res.data;
  },

  logout: async (): Promise<void> => {
    try {
      await request('/auth/logout', { method: 'POST' }, false);
    } finally {
      setStoredToken(null);
    }
  },

  getRepositories: async (): Promise<RepositoryItem[]> => {
    const res = await request<{ data: RepositoryItem[] }>('/repositories');
    return res.data ?? [];
  },

  getRepository: async (repoId: string): Promise<RepositoryItem> => {
    const res = await request<{ data: RepositoryItem }>(`/repositories/${encodeURIComponent(repoId)}`);
    return res.data;
  },

  triggerIndex: async (repoId: string): Promise<IndexResult> => {
    return request<IndexResult>(`/repositories/${encodeURIComponent(repoId)}/index`, {
      method: 'POST',
    });
  },

  queryMemory: async (
    repoId: string,
    payload: { queryText: string; changedFiles?: string[]; limit?: number; prLimit?: number }
  ): Promise<MemoryQueryResponse> => {
    return request<MemoryQueryResponse>(`/repositories/${encodeURIComponent(repoId)}/memory/query`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getReviews: async (params: {
    repoId?: string;
    status?: string;
    page?: number;
    limit?: number;
  } = {}): Promise<PaginatedJobs> => {
    const qs = new URLSearchParams();
    if (params.repoId) qs.set('repoId', params.repoId);
    if (params.status) qs.set('status', params.status);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString();
    return request<PaginatedJobs>(`/reviews${suffix ? `?${suffix}` : ''}`);
  },

  getReviewDetail: async (
    jobId: string
  ): Promise<{ job: ReviewJob; report: ReviewReport | null }> => {
    const res = await request<{ data: { job: ReviewJob; report: ReviewReport | null } }>(
      `/reviews/${encodeURIComponent(jobId)}`
    );
    return res.data;
  },

  retryReview: async (jobId: string): Promise<ReviewJob> => {
    const res = await request<{ data: ReviewJob }>(`/reviews/${encodeURIComponent(jobId)}/retry`, {
      method: 'POST',
    });
    return res.data;
  },

  submitFeedback: async (
    findingId: string,
    action: FeedbackAction,
    comment?: string
  ): Promise<void> => {
    await request(`/reviews/findings/${encodeURIComponent(findingId)}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ action, ...(comment ? { comment } : {}) }),
    });
  },

  getSystemServices: async (): Promise<ServiceHealth[]> => {
    const res = await request<{ data: ServiceHealth[] }>('/system/services');
    return res.data ?? [];
  },
};

