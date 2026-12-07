// Calls to this app's own server, and links to the official e-RaktKosh pages.
import type { Health, Task } from './types.ts';

export const portal = 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/stockAvailability.cnt';
export const official: Record<Task, string> = {
  stock: portal,
  directory: 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt',
  camps: 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/campSchedule.cnt',
};

export async function post<T>(path: 'interpret' | 'demo' | 'search', data: unknown, timeout = 32000): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(timeout),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'The request failed. Please try again.');
  return payload as T;
}

// Null when the server cannot be reached; the app then behaves as if Groq were available.
export async function fetchHealth(): Promise<Health | null> {
  try {
    const response = await fetch('/api/health');
    return response.ok ? ((await response.json()) as Health) : null;
  } catch {
    return null;
  }
}
