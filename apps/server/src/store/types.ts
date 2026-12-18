import type { AuthoritativeRoom } from '../game/types.js';

/**
 * Room persistence. Each write carries its own TTL so the service can apply the
 * rolling active-room TTL or the fixed post-scoring grace window.
 */
export interface RoomStore {
  get(code: string): Promise<AuthoritativeRoom | null>;
  /** Atomically create the room. Returns false when the code already exists. */
  create(room: AuthoritativeRoom, ttlMs: number): Promise<boolean>;
  save(room: AuthoritativeRoom, ttlMs: number): Promise<void>;
  delete(code: string): Promise<void>;
  listCodes(): Promise<string[]>;
  close(): Promise<void>;
}
