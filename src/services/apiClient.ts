import { auth } from './firebase';

const DEFAULT_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const DEFAULT_TIMEOUT_MS = 25000;
const CUSTOM_URL_TIMEOUT_MS = 6000;

export function getExternalApiUrl(): string {
  try {
    const saved = localStorage.getItem('frs_external_api_url');
    if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  } catch {
    // ignore storage errors
  }
  return '';
}

export function getApiBaseUrl(): string {
  const custom = getExternalApiUrl();
  if (custom) return custom;
  return DEFAULT_BASE;
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function apiRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown } = {},
): Promise<T> {
  const primaryBase = getApiBaseUrl();
  const headers = await getBearerHeaders();
  const init: RequestInit = {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  };

  let resp: Response;
  try {
    const timeout = primaryBase !== DEFAULT_BASE ? CUSTOM_URL_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
    resp = await fetchWithTimeout(`${primaryBase}${path}`, init, timeout);
  } catch (err) {
    // If a custom external FastAPI URL timed out or is unreachable, fall back to built-in backend
    if (primaryBase !== DEFAULT_BASE) {
      resp = await fetchWithTimeout(`${DEFAULT_BASE}${path}`, init, DEFAULT_TIMEOUT_MS);
    } else {
      throw err instanceof Error && err.name === 'AbortError'
        ? new Error('Server took too long to respond. Please try again.')
        : err;
    }
  }

  const text = await resp.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!resp.ok) {
    const msg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${resp.status})`;
    throw new Error(msg);
  }
  return data as T;
}
