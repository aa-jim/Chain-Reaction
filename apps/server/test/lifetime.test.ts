import { afterEach, describe, expect, it } from 'vitest';
import type { RoomState, ScoringResult, SessionGrant } from '@exquisite-chain/shared-types';
import { createApp, type AppContext } from '../src/app.js';
import type { GameConfig } from '../src/config.js';
import { RawClient } from '../src/testing/client.js';

const apps: AppContext[] = [];
const clients: RawClient[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  for (const app of apps.splice(0)) await app.close();
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function startApp(config: Partial<GameConfig>): Promise<{ app: AppContext; url: string }> {
  const app = await createApp({ config: { port: 0, warningSeconds: 0, ...config } });
  await app.start();
  apps.push(app);
  const address = app.httpServer.address();
  if (!address || typeof address !== 'object') throw new Error('No port');
  return { app, url: `http://localhost:${address.port}` };
}

async function connect(url: string, label: string): Promise<RawClient> {
  const client = await RawClient.connect(url, label);
  clients.push(client);
  return client;
}

async function fourPlayers(url: string) {
  const players: RawClient[] = [];
  for (let i = 0; i < 4; i += 1) players.push(await connect(url, `P${i}`));
  const [host] = players as [RawClient];
  const grant = (await host.expectAckOk('room:create', { hostName: 'Host' })) as SessionGrant;
  host.playerId = grant.playerId;
  host.sessionToken = grant.sessionToken;
  for (let i = 1; i < 4; i += 1) {
    const client = players[i]!;
    const joined = (await client.expectAckOk('room:join', { code: grant.code, name: `P${i}` })) as SessionGrant;
    client.playerId = joined.playerId;
    client.sessionToken = joined.sessionToken;
  }
  return { players, code: grant.code };
}

describe('room lifetime (rolling TTL + fixed grace window)', () => {
  it('refreshes the rolling TTL on room events and expires the room after the grace window', async () => {
    const { app, url } = await startApp({
      roomTtlMs: 600,
      roomGraceTtlMs: 400,
      stepDurationMs: 30,
      votingDurationMs: 60,
    });
    const { players, code } = await fourPlayers(url);
    const [host] = players as [RawClient];

    // A lobby event (ready) refreshes the rolling TTL.
    await sleep(350);
    await host.expectAckOk('room:ready', { ready: true });
    await sleep(350); // 700ms since creation, 350ms since refresh
    expect(await app.store.get(code)).not.toBeNull();

    for (const client of players) await client.expectAckOk('room:ready', { ready: true });
    await host.expectAckOk('room:start', {});

    // Let every step auto-pass and voting time out.
    const result = await host.waitFor<ScoringResult>('scoring:result', () => true, { timeoutMs: 4000 });
    const scoredAt = Date.now();
    expect(result.leaderboard.every((row) => row.points === 0)).toBe(true);
    const scoredRoom = await app.store.get(code);
    expect(scoredRoom?.phase).toBe('scoring');
    expect(scoredRoom?.graceExpiresAt).not.toBeNull();

    // Saves during the grace window must not extend it.
    await sleep(Math.max(0, 150 - (Date.now() - scoredAt)));
    const resumed = await connect(url, 'resume');
    const ack = (await resumed.expectAckOk('player:reconnect', {
      code,
      playerId: host.playerId,
      sessionToken: host.sessionToken,
    })) as { room: RoomState };
    expect(ack.room.phase).toBe('scoring');
    const saved = await app.store.get(code);
    expect(saved?.graceExpiresAt).toBe(scoredRoom?.graceExpiresAt);

    await sleep(Math.max(0, 480 - (Date.now() - scoredAt)));
    expect(await app.store.get(code)).toBeNull();
  }, 10_000);

  it('Play again keeps the room code and tokens, returns to lobby and restarts the rolling TTL', async () => {
    const { app, url } = await startApp({
      roomTtlMs: 900,
      roomGraceTtlMs: 300,
      stepDurationMs: 25,
      votingDurationMs: 50,
    });
    const { players, code } = await fourPlayers(url);
    const [host] = players as [RawClient];
    for (const client of players) await client.expectAckOk('room:ready', { ready: true });
    await host.expectAckOk('room:start', {});
    await host.waitFor<ScoringResult>('scoring:result', () => true, { timeoutMs: 4000 });
    const scoredAt = Date.now();

    // Play again before the grace window closes.
    const restarted = (await host.expectAckOk('room:restart', {})) as { room: RoomState };
    expect(restarted.room.phase).toBe('lobby');
    expect(restarted.room.code).toBe(code);
    expect(restarted.room.players.map((p) => p.id)).toEqual(players.map((p) => p.playerId));
    expect(restarted.room.players.every((p) => p.ready === false)).toBe(true);
    const room = await app.store.get(code);
    expect(room?.graceExpiresAt).toBeNull();

    // Past the old grace deadline but within the restarted rolling TTL, the room is alive.
    await sleep(Math.max(0, 500 - (Date.now() - scoredAt)));
    expect(await app.store.get(code)).not.toBeNull();

    // Existing session tokens still resume the seat; no new token was minted.
    const resumed = await connect(url, 'resume-after-restart');
    const ack = (await resumed.expectAckOk('player:reconnect', {
      code,
      playerId: host.playerId,
      sessionToken: host.sessionToken,
    })) as { room: RoomState };
    expect(ack.room.phase).toBe('lobby');

    // And the refreshed rolling TTL (900ms from the reconnect) is still valid.
    await sleep(500);
    expect(await app.store.get(code)).not.toBeNull();
  }, 10_000);
});
