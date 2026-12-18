import { io, type Socket } from 'socket.io-client';
import type {
  Ack,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@exquisite-chain/shared-types';

export interface RecordedEvent {
  event: string;
  payload: unknown;
}

type Listener = () => void;

/**
 * Raw Socket.IO test/harness client. Records every inbound event so tests can
 * assert exact payload shapes and verify nothing leaked over the wire.
 */
export class RawClient {
  readonly socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  readonly history: RecordedEvent[] = [];
  readonly id: string;
  playerId: string | null = null;
  sessionToken: string | null = null;
  private readonly listeners = new Set<Listener>();

  constructor(url: string, label: string) {
    this.id = label;
    this.socket = io(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    this.socket.onAny((event: string, payload: unknown) => {
      this.history.push({ event, payload });
      for (const listener of [...this.listeners]) listener();
    });
  }

  static async connect(url: string, label: string): Promise<RawClient> {
    const client = new RawClient(url, label);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${label}: connect timeout`)), 5000);
      client.socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      client.socket.once('connect_error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    return client;
  }

  mark(): number {
    return this.history.length;
  }

  eventsSince(mark: number, event?: string): RecordedEvent[] {
    return this.history.slice(mark).filter((item) => (event ? item.event === event : true));
  }

  async emitAck(event: string, payload: unknown = {}, timeoutMs = 5000): Promise<Ack<unknown>> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${this.id}: ack timeout for ${event}`)), timeoutMs);
      (this.socket.emit as (ev: string, data: unknown, cb: (result: Ack<unknown>) => void) => void)(
        event,
        payload,
        (result: Ack<unknown>) => {
          clearTimeout(timer);
          resolve(result);
        },
      );
    });
  }

  /** Resolves with the first matching recorded event at or after `from`, or waits for one. */
  async waitFor<T = unknown>(
    event: string,
    predicate: (payload: T) => boolean = () => true,
    options: { from?: number; timeoutMs?: number } = {},
  ): Promise<T> {
    const from = options.from ?? 0;
    const timeoutMs = options.timeoutMs ?? 5000;

    // Use the record itself (not its payload) so events with an undefined payload still resolve.
    const find = (): RecordedEvent | undefined => {
      for (let i = from; i < this.history.length; i += 1) {
        const item = this.history[i]!;
        if (item.event === event && predicate(item.payload as T)) return item;
      }
      return undefined;
    };

    const existing = find();
    if (existing) return existing.payload as T;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners.delete(check);
        reject(
          new Error(
            `${this.id}: timed out waiting for ${event}. Recent: ${this.history
              .slice(-8)
              .map((item) => item.event)
              .join(', ')}`,
          ),
        );
      }, timeoutMs);
      const check = () => {
        const match = find();
        if (!match) return;
        clearTimeout(timer);
        this.listeners.delete(check);
        resolve(match.payload as T);
      };
      this.listeners.add(check);
    });
  }

  /** Resolves with all events of a type once at least `count` have been recorded since `from`. */
  async waitForEvents<T = unknown>(
    event: string,
    count: number,
    options: { from?: number; timeoutMs?: number } = {},
  ): Promise<T[]> {
    const from = options.from ?? 0;
    const timeoutMs = options.timeoutMs ?? 5000;
    return new Promise<T[]>((resolve, reject) => {
      const collect = (): T[] | null => {
        const matches = this.eventsSince(from, event).map((item) => item.payload as T);
        return matches.length >= count ? matches : null;
      };
      const existing = collect();
      if (existing) {
        resolve(existing);
        return;
      }
      const timer = setTimeout(() => {
        this.listeners.delete(check);
        reject(new Error(`${this.id}: timed out waiting for ${count} × ${event}`));
      }, timeoutMs);
      const check = () => {
        const matches = collect();
        if (!matches) return;
        clearTimeout(timer);
        this.listeners.delete(check);
        resolve(matches);
      };
      this.listeners.add(check);
    });
  }

  async expectAckOk(event: string, payload: unknown = {}): Promise<unknown> {
    const result = await this.emitAck(event, payload);
    if (!result.ok) {
      throw new Error(`${this.id}: ${event} failed: ${result.error.code} — ${result.error.message}`);
    }
    return result.data;
  }

  async expectAckError(event: string, payload: unknown, code: string): Promise<void> {
    const result = await this.emitAck(event, payload);
    if (result.ok) throw new Error(`${this.id}: expected ${event} to fail with ${code}, but it succeeded`);
    if (result.error.code !== code) {
      throw new Error(`${this.id}: expected ${code}, got ${result.error.code} (${result.error.message})`);
    }
  }

  disconnect(): void {
    this.socket.disconnect();
  }
}
