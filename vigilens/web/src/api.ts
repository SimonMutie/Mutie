export const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T = any>(path: string, opts: { method?: string; token?: string; json?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 12000);
  try {
    const r = await fetch(API_BASE + path, {
      method: opts.method || (opts.json ? 'POST' : 'GET'),
      headers: {
        ...(opts.json ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.token ? { Authorization: 'Bearer ' + opts.token } : {}),
      },
      body: opts.json ? JSON.stringify(opts.json) : undefined,
      signal: ctrl.signal,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(r.status, (data as { error?: string }).error || `Request failed (${r.status})`);
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'No connection');
  } finally {
    clearTimeout(timer);
  }
}

export const store = {
  get<T>(k: string, d: T): T {
    try { const v = localStorage.getItem('vg.' + k); return v == null ? d : (JSON.parse(v) as T); } catch { return d; }
  },
  set(k: string, v: unknown) {
    try { localStorage.setItem('vg.' + k, JSON.stringify(v)); } catch { /* storage full or blocked */ }
  },
  del(k: string) { try { localStorage.removeItem('vg.' + k); } catch { /* ignore */ } },
};

export function hhmm(ms: number | null | undefined): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' });
}
export function ago(ms: number | null | undefined, nowMs = Date.now()): string {
  if (!ms) return 'never';
  const m = Math.round((nowMs - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min ago`;
  return `${Math.floor(h / 24)} days ago`;
}
