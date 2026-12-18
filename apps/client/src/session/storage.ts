/**
 * Durable seat credentials.
 *
 * The client persists ONLY { code, playerId, sessionToken }, one entry per room code
 * (`exquisite-chain:session:<code>`), so separate room tabs never clobber each other.
 * The active room code comes from the URL, never from storage.
 */
export interface StoredSession {
  code: string;
  playerId: string;
  sessionToken: string;
}

const PREFIX = 'exquisite-chain:session:';

function keyFor(code: string): string {
  return `${PREFIX}${code.trim().toUpperCase()}`;
}

function isStoredSession(value: unknown, expectedCode: string): value is StoredSession {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.code === expectedCode &&
    typeof candidate.playerId === 'string' &&
    candidate.playerId.length > 0 &&
    typeof candidate.sessionToken === 'string' &&
    candidate.sessionToken.length > 0
  );
}

export function loadSession(code: string): StoredSession | null {
  const normalized = code.trim().toUpperCase();
  try {
    const raw = window.localStorage.getItem(keyFor(normalized));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isStoredSession(parsed, normalized)) {
      window.localStorage.removeItem(keyFor(normalized));
      return null;
    }
    // Re-write only the three allowed fields.
    return { code: parsed.code, playerId: parsed.playerId, sessionToken: parsed.sessionToken };
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  const record: StoredSession = {
    code: session.code.trim().toUpperCase(),
    playerId: session.playerId,
    sessionToken: session.sessionToken,
  };
  try {
    window.localStorage.setItem(keyFor(record.code), JSON.stringify(record));
  } catch {
    // Storage can be unavailable (private mode / quota). The seat still works in-memory.
  }
}

export function clearSession(code: string): void {
  try {
    window.localStorage.removeItem(keyFor(code));
  } catch {
    // ignore
  }
}
