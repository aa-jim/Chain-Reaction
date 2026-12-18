import { createClient, type RedisClientType } from 'redis';
import type { AuthoritativeRoom } from '../game/types.js';
import type { RoomStore } from './types.js';

const KEY_PREFIX = 'chain-reaction:room:';
const INDEX_KEY = 'chain-reaction:rooms';

function secondsFromMs(ttlMs: number): number {
  return Math.max(1, Math.ceil(ttlMs / 1000));
}

/**
 * Redis-backed room store. One JSON document per room with a Redis TTL, plus an
 * index set so the scheduler can recover pending deadlines after a restart.
 * Expiry is handled entirely by Redis (no manual sweep).
 */
export class RedisRoomStore implements RoomStore {
  private readonly client: RedisClientType;

  constructor(url: string) {
    this.client = createClient({ url });
    this.client.on('error', (error) => {
      console.error('[redis] client error', error instanceof Error ? error.message : error);
    });
  }

  async connect(): Promise<void> {
    if (!this.client.isOpen) await this.client.connect();
  }

  private key(code: string): string {
    return `${KEY_PREFIX}${code}`;
  }

  async get(code: string): Promise<AuthoritativeRoom | null> {
    const raw = await this.client.get(this.key(code));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthoritativeRoom;
    } catch {
      await this.client.multi().del(this.key(code)).sRem(INDEX_KEY, code).exec();
      return null;
    }
  }

  async create(room: AuthoritativeRoom, ttlMs: number): Promise<boolean> {
    const result = await this.client.set(this.key(room.code), JSON.stringify(room), {
      NX: true,
      EX: secondsFromMs(ttlMs),
    });
    if (result !== 'OK') return false;
    await this.client.sAdd(INDEX_KEY, room.code);
    return true;
  }

  async save(room: AuthoritativeRoom, ttlMs: number): Promise<void> {
    await this.client
      .multi()
      .set(this.key(room.code), JSON.stringify(room), { EX: secondsFromMs(ttlMs) })
      .sAdd(INDEX_KEY, room.code)
      .exec();
  }

  async delete(code: string): Promise<void> {
    await this.client.multi().del(this.key(code)).sRem(INDEX_KEY, code).exec();
  }

  async listCodes(): Promise<string[]> {
    const codes = await this.client.sMembers(INDEX_KEY);
    // Drop index entries whose room key already expired.
    if (codes.length > 0) {
      const values = await this.client.mGet(codes.map((code) => this.key(code)));
      const stale = codes.filter((_, index) => values[index] === null);
      if (stale.length > 0) await this.client.sRem(INDEX_KEY, stale);
    }
    return codes;
  }

  async close(): Promise<void> {
    if (this.client.isOpen) await this.client.quit();
  }
}
