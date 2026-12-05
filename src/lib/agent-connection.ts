const storageKey = 'chile2:agent-connection';

type PendingConnection = {
  userId: string;
  existingIds: string[];
  returnTo: string;
};

export function pendingAgentConnection(userId: string): PendingConnection | null {
  try {
    const pending = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    return pending?.userId === userId && Array.isArray(pending.existingIds) &&
      typeof pending.returnTo === 'string' && /^\/(?:\?|#|$)/.test(pending.returnTo) ? pending : null;
  } catch {
    return null;
  }
}

export function saveAgentConnection(pending: PendingConnection | null) {
  try {
    if (pending) sessionStorage.setItem(storageKey, JSON.stringify(pending));
    else sessionStorage.removeItem(storageKey);
  } catch {
    // The open terminal can still listen when browser storage is unavailable.
  }
}
