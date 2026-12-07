// Calls to the server's admin API. The session cookie goes with each call automatically.
import type { AdminSession, ApiKey, AuditEntry, Health, UsageDay } from '../types.ts';

export class SignedOut extends Error {}

async function call<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: data === undefined ? 'GET' : 'POST',
    headers: data === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const reply = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (response.status === 401) throw new SignedOut(reply.error || 'Please sign in again.');
  if (!response.ok) throw new Error(reply.error || `The server answered ${response.status}.`);
  return reply as T;
}

export const adminApi = {
  session: () => call<AdminSession>('/api/auth/session'),
  signOut: () => call<object>('/api/auth/logout', {}),
  health: () => call<Health>('/api/health'),
  keys: () => call<{ keys: ApiKey[] }>('/api/admin/keys').then((reply) => reply.keys),
  createKey: (name: string, dailyLimit: number) =>
    call<{ key: ApiKey; secret: string }>('/api/admin/keys', { name, dailyLimit }),
  revokeKey: (id: number) => call<{ key: ApiKey }>('/api/admin/keys/revoke', { id }),
  usage: () => call<{ usage: UsageDay[] }>('/api/admin/usage').then((reply) => reply.usage),
  audit: () => call<{ entries: AuditEntry[] }>('/api/admin/audit').then((reply) => reply.entries),
};
