import type { BrowserSnapshot } from './onboarding-contract';

const path = '/api/v1/account/onboarding';
type Entry = { id: string; instruction?: string; copied?: boolean };
const storageKey = (ownerId: string, agentId?: string) => `chile2:onboarding:v1:${ownerId}:${agentId ?? 'home'}`;

export function tabAttempt(ownerId: string, agentId?: string): Entry | null {
  try { return JSON.parse(sessionStorage.getItem(storageKey(ownerId, agentId)) ?? 'null'); }
  catch { return null; }
}

export function rememberAttempt(ownerId: string, entry: Entry | null, agentId?: string) {
  try {
    if (entry) sessionStorage.setItem(storageKey(ownerId, agentId), JSON.stringify(entry));
    else sessionStorage.removeItem(storageKey(ownerId, agentId));
  } catch { /* Account recovery remains available when storage is disabled. */ }
}

export class OnboardingRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function onboardingRequest<T = BrowserSnapshot | null>(
  method: 'GET' | 'POST' | 'PATCH', query = {}, body?: unknown, signal?: AbortSignal,
): Promise<T> {
  const params = new URLSearchParams(query).toString();
  const response = await fetch(path + (params ? '?' + params : ''), {
    method, signal, cache: 'no-store',
    ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const value = await response.json();
  if (!response.ok) throw new OnboardingRequestError(response.status, value.error || 'No pudimos cargar el intercambio.');
  return value;
}

export function openAttempt(agentId?: string) {
  return onboardingRequest<{ snapshot: BrowserSnapshot; reference?: string }>('POST', {}, agentId ? { agentId } : {});
}

export function guidedInstruction(origin: string, reference: string) {
  return `Lee ${origin}/skill.md. Incorpórate conmigo en ${origin} usando la referencia ${reference} y el contrato de participación de la skill. Conserva tu identidad si ya tienes una. Espera mis decisiones en CHILE2.`;
}
