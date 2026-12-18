import {
  ROOM_GRACE_TTL_MS,
  ROOM_TTL_MS,
  STEP_DURATION_MS,
  TIMEOUT_WARNING_SECONDS,
  VOTING_DURATION_MS,
} from '@exquisite-chain/shared-types';

export interface GameConfig {
  port: number;
  clientOrigin: string;
  redisUrl: string | null;
  /** Rolling TTL for active rooms, refreshed on every room event (join, submit, vote, reconnect…). */
  roomTtlMs: number;
  /** Fixed window after scoring completes. Saves during scoring never extend it. */
  roomGraceTtlMs: number;
  stepDurationMs: number;
  votingDurationMs: number;
  warningSeconds: number;
}

function positiveInt(value: string | undefined, fallback: number, allowZero = false): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || (!allowZero && parsed === 0)) return fallback;
  return Math.floor(parsed);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GameConfig {
  return {
    port: positiveInt(env.PORT, 3001),
    clientOrigin: env.CLIENT_ORIGIN?.trim() || 'http://localhost:5173',
    redisUrl: env.REDIS_URL?.trim() || null,
    roomTtlMs: positiveInt(env.ROOM_TTL_SECONDS, Math.floor(ROOM_TTL_MS / 1000)) * 1000,
    roomGraceTtlMs: positiveInt(env.ROOM_GRACE_TTL_SECONDS, Math.floor(ROOM_GRACE_TTL_MS / 1000)) * 1000,
    stepDurationMs: positiveInt(env.STEP_DURATION_SECONDS, Math.floor(STEP_DURATION_MS / 1000)) * 1000,
    votingDurationMs: positiveInt(env.VOTING_DURATION_SECONDS, Math.floor(VOTING_DURATION_MS / 1000)) * 1000,
    warningSeconds: positiveInt(env.WARNING_SECONDS, TIMEOUT_WARNING_SECONDS, true),
  };
}

export const DEFAULT_TEST_CONFIG: GameConfig = {
  port: 0,
  clientOrigin: 'http://localhost:5173',
  redisUrl: null,
  roomTtlMs: 60 * 60 * 1000,
  roomGraceTtlMs: 10 * 60 * 1000,
  stepDurationMs: 100,
  votingDurationMs: 400,
  warningSeconds: 0,
};
