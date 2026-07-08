const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

export interface StoredAuth {
  accessToken: string;
  refreshToken: string;
}

export function getStoredAuth(): StoredAuth | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('prepromo_auth');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredAuth;
  } catch {
    return null;
  }
}

export function setStoredAuth(auth: StoredAuth) {
  localStorage.setItem('prepromo_auth', JSON.stringify(auth));
}

export function clearStoredAuth() {
  localStorage.removeItem('prepromo_auth');
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const auth = getStoredAuth();
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (auth?.accessToken) {
    headers.set('Authorization', `Bearer ${auth.accessToken}`);
  }

  const response = await fetch(`${API_URL}${path}`, { ...options, headers });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body?.error?.message ?? `Request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export async function login(email: string, password: string) {
  const data = await apiFetch<{
    tokens: { accessToken: string; refreshToken: string };
  }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setStoredAuth(data.tokens);
  return data;
}

export async function fetchDrafts(status?: string) {
  const query = status ? `?status=${status}` : '';
  return apiFetch<{ drafts: import('@prepromo/shared').ContentDraftPublic[] }>(`/drafts${query}`);
}

export async function fetchTrends() {
  return apiFetch<{ trends: import('@prepromo/shared').TrendPublic[] }>('/trends');
}

export async function approveDraft(id: string, note?: string) {
  return apiFetch<{ draft: import('@prepromo/shared').ContentDraftPublic }>(`/drafts/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });
}

export async function rejectDraft(id: string, note?: string) {
  return apiFetch<{ draft: import('@prepromo/shared').ContentDraftPublic }>(`/drafts/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });
}

export async function runPipeline() {
  return apiFetch<{ jobId: string; jobName: string }>('/pipeline/run', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function discoverTrends() {
  return apiFetch<{ jobId: string; jobName: string }>('/pipeline/discover-trends', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function generateMedia(draftId?: string) {
  return apiFetch<{ jobId: string; jobName: string }>('/pipeline/generate-media', {
    method: 'POST',
    body: JSON.stringify({ draftId }),
  });
}

export async function publishDraft(draftId?: string) {
  return apiFetch<{ jobId: string; jobName: string }>('/pipeline/publish', {
    method: 'POST',
    body: JSON.stringify({ draftId }),
  });
}
