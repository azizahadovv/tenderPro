const BASE = (import.meta.env.VITE_API || '').replace(/\/$/, '');

export function token() { return localStorage.getItem('token') || ''; }
export function setToken(t: string) { localStorage.setItem('token', t); }
export function logout() { localStorage.removeItem('token'); localStorage.removeItem('user'); location.reload(); }

export async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(opts.headers as any || {}) };
  if (token()) headers['Authorization'] = 'Bearer ' + token();
  const res = await fetch(BASE + path, { ...opts, headers });
  if (res.status === 401) { if (path !== '/api/auth/login') logout(); }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error((data && data.error) || res.statusText);
  return data as T;
}
export const get = <T = any>(p: string) => api<T>(p);
export const post = <T = any>(p: string, body?: any) => api<T>(p, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
export const patch = <T = any>(p: string, body?: any) => api<T>(p, { method: 'PATCH', body: JSON.stringify(body) });
export const put = <T = any>(p: string, body?: any) => api<T>(p, { method: 'PUT', body: JSON.stringify(body) });
export const del = <T = any>(p: string) => api<T>(p, { method: 'DELETE' });

export type User = { id: number; username: string; fullName: string; role: 'ADMIN' | 'BROKER' | 'PRICER' | 'VIEWER'; brokerName?: string };
export function currentUser(): User | null { try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; } }
export const isAdmin = () => currentUser()?.role === 'ADMIN';
export const canEdit = () => !!currentUser() && currentUser()!.role !== 'VIEWER';

export type Refs = { lists: Record<string, string[]>; firms: { id: number; name: string; stir?: string }[]; colors: Record<string, string>; cutoffHour: number };
let refsCache: Refs | null = null;
export async function refs(): Promise<Refs> { if (!refsCache) refsCache = await get<Refs>('/api/refs'); return refsCache; }
export function resetRefs() { refsCache = null; }
export function wsUrl() { const b = BASE || location.origin; return b.replace(/^http/, 'ws') + '/ws'; }

// ---- formatlar ----
export const fmtMoney = (v: any, dec = 0) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? (v ?? '') : Number(v).toLocaleString('ru-RU', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace(/,/g, '.');
export const fmtDt = (v: any) => { if (!v) return ''; const d = new Date(v); if (isNaN(d.getTime())) return String(v); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
export const fmtD = (v: any) => { if (!v) return ''; const d = new Date(v); if (isNaN(d.getTime())) return String(v); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`; };
