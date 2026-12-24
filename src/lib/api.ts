// In-memory session token (never stored in localStorage); cookies persist sessions across refreshes.
let memoryToken = '';

export function setMemoryToken(token: string) {
  memoryToken = token || '';
}

export function getMemoryToken(): string {
  return memoryToken;
}

export interface ApiError extends Error {
  status?: number;
  data?: any;
  isNetwork?: boolean;
}

export function isNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as ApiError;
  if (e.isNetwork) return true;
  const msg = String(e.message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network request failed') ||
    msg.includes('check your network connection')
  );
}

export async function api<T = any>(
  url: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    const err: ApiError = new Error('Please check your network connection and try again.');
    err.isNetwork = true;
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: ApiError = new Error(data.error || 'Request failed. Please try again.');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export async function downloadReportCsv(queryString: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (memoryToken) headers.Authorization = `Bearer ${memoryToken}`;
  const res = await fetch(`/api/reports/csv?${queryString}`, {
    headers,
    credentials: 'include',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not download CSV report.');
  }
  const blob = await res.blob();
  const disp = res.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : 'fleettrack-report.csv';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadManagementReportCsv(type: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (memoryToken) headers.Authorization = `Bearer ${memoryToken}`;
  const res = await fetch(`/api/enterprise/reports/${encodeURIComponent(type)}/csv`, {
    headers,
    credentials: 'include',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not download management CSV report.');
  }
  const blob = await res.blob();
  const disp = res.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : `fleettrack-${type}-report.csv`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatAgo(t: number): string {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} days ago`;
}

export function formatMins(m: number): string {
  if (!Number.isFinite(m) || m < 0) return '0 min';
  if (m < 60) return `${Math.round(m)} min`;
  return `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`;
}

export function formatDateTime(value: string | number | null | undefined): string {
  if (!value) return 'Not set';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return 'Not set';
  return d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export function toLocalDateTimeInput(ms: number): string {
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
