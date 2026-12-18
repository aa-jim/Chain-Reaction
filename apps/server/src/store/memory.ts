import type { AuthoritativeRoom } from '../game/types.js';
import type { RoomStore } from './types.js';

interface Entry {
  room: AuthoritativeRoom;
  expiresAt: number;
}

/** In-memory adapter for tests and local dev without Redis. Values are cloned on read/write. */
export class MemoryRoomStore implements RoomStore {
  private readonly rooms = new Map<string, Entry>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  private prune(code: string): void {
    const entry = this.rooms.get(code);
    if (entry && entry.expiresAt <= this.now()) this.rooms.delete(code);
  }

  async get(code: string): Promise<AuthoritativeRoom | null> {
    this.prune(code);
    const entry = this.rooms.get(code);
    return entry ? structuredClone(entry.room) : null;
  }

  async create(room: AuthoritativeRoom, ttlMs: number): Promise<boolean> {
    this.prune(room.code);
    if (this.rooms.has(room.code)) return false;
    this.rooms.set(room.code, {
      room: structuredClone(room),
      expiresAt: this.now() + Math.max(1, ttlMs),
    });
    return true;
  }

  async save(room: AuthoritativeRoom, ttlMs: number): Promise<void> {
    this.rooms.set(room.code, {
      room: structuredClone(room),
      expiresAt: this.now() + Math.max(1, ttlMs),
    });
  }

  async delete(code: string): Promise<void> {
    this.rooms.delete(code);
  }

  async listCodes(): Promise<string[]> {
    for (const code of [...this.rooms.keys()]) this.prune(code);
    return [...this.rooms.keys()];
  }

  async close(): Promise<void> {
    this.rooms.clear();
  }
}
