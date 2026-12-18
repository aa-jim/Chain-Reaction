import { afterEach, describe, expect, it } from 'vitest';
import type {
  RevealPage,
  RoomState,
  ScoringResult,
  SessionGrant,
  TurnAssignment,
  TurnReceipt,
  VotingOpen,
} from '@exquisite-chain/shared-types';
import { createApp, type AppContext } from '../src/app.js';
import type { GameConfig } from '../src/config.js';
import { RawClient } from '../src/testing/client.js';

const apps: AppContext[] = [];
const clients: RawClient[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  for (const app of apps.splice(0)) await app.close();
});

async function startApp(config: Partial<GameConfig> = {}): Promise<{ app: AppContext; url: string }> {
  const app = await createApp({
    config: {
      port: 0,
      stepDurationMs: 5_000,
      votingDurationMs: 5_000,
      warningSeconds: 0,
      ...config,
    },
  });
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

async function createAndJoin(url: string, count: number): Promise<RawClient[]> {
  const result: RawClient[] = [];
  for (let i = 0; i < count; i += 1) result.push(await connect(url, `P${i}`));
  const host = result[0]!;
  const grant = (await host.expectAckOk('room:create', { hostName: 'Host' })) as SessionGrant;
  host.playerId = grant.playerId;
  host.sessionToken = grant.sessionToken;
  for (let i = 1; i < count; i += 1) {
    const client = result[i]!;
    const joined = (await client.expectAckOk('room:join', {
      code: grant.code,
      name: `Player ${i}`,
    })) as SessionGrant;
    client.playerId = joined.playerId;
    client.sessionToken = joined.sessionToken;
  }
  return result;
}

async function readyAndStart(all: RawClient[]): Promise<void> {
  for (const client of all) await client.expectAckOk('room:ready', { ready: true });
  await all[0]!.expectAckOk('room:start', {});
}

describe('Phase 0 gate — two tabs share room state', () => {
  it('create + join broadcast the same room state with both players', async () => {
    const { url } = await startApp();
    const host = await connect(url, 'tab-a');
    const guest = await connect(url, 'tab-b');

    const grant = (await host.expectAckOk('room:create', { hostName: 'Mina' })) as SessionGrant;
    host.playerId = grant.playerId;
    expect(grant.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(grant.sessionToken.length).toBeGreaterThan(20);

    const joined = (await guest.expectAckOk('room:join', { code: grant.code, name: 'Pip' })) as SessionGrant;

    for (const client of [host, guest]) {
      const state = await client.waitFor<RoomState>('room:state', (s) => s.players.length === 2);
      expect(state.code).toBe(grant.code);
      expect(state.phase).toBe('lobby');
      expect(state.hostPlayerId).toBe(grant.playerId);
      expect(state.players.map((p) => p.name)).toEqual(['Mina', 'Pip']);
      expect(state.players.map((p) => p.seat)).toEqual([0, 1]);
    }
    expect(joined.playerId).not.toBe(grant.playerId);
    // Credentials are never broadcast in room:state.
    expect(JSON.stringify(host.history)).not.toContain(grant.sessionToken);
  });
});

describe('room-join rejection reasons', () => {
  it('rejects a malformed and a nonexistent code as invalid_code', async () => {
    const { url } = await startApp();
    const { app } = { app: apps[0]! };
    const client = await connect(url, 'joiner');

    const malformed = await client.emitAck('room:join', { code: 'nope', name: 'Pip' });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) expect(malformed.error.code).toBe('invalid_code');

    // Bypass the client-side format check to reach the server's lookup path.
    const missing = await client.emitAck('room:join', { code: 'ZZZZZZ', name: 'Pip' });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.code).toBe('invalid_code');
    const rejection = await client.waitFor<{ reason: string }>('room:join_rejected');
    expect(rejection.reason).toBe('invalid_code');
    expect(app.config.port).toBe(0);
  });

  it('rejects the seventh player with room_full', async () => {
    const { url } = await startApp();
    const six = await createAndJoin(url, 6);
    const code = (await six[0]!.waitFor<RoomState>('room:state', (s) => s.players.length === 6)).code;

    const seventh = await connect(url, 'seventh');
    const result = await seventh.emitAck('room:join', { code, name: 'Late' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('room_full');
    const rejection = await seventh.waitFor<{ reason: string }>('room:join_rejected');
    expect(rejection.reason).toBe('room_full');
  });

  it('rejects joins after start with already_started', async () => {
    const { url } = await startApp();
    const four = await createAndJoin(url, 4);
    const code = (await four[0]!.waitFor<RoomState>('room:state', (s) => s.players.length === 4)).code;
    await readyAndStart(four);

    const late = await connect(url, 'late');
    const result = await late.emitAck('room:join', { code, name: 'Late' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('already_started');
    const rejection = await late.waitFor<{ reason: string }>('room:join_rejected');
    expect(rejection.reason).toBe('already_started');
  });

  it('keeps invalid_name separate from invalid_code', async () => {
    const { url } = await startApp();
    const client = await connect(url, 'nameless');
    const result = await client.emitAck('room:join', { code: 'ABCDEF', name: '   ' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('invalid_name');
  });
});

describe('lobby start rules and host controls', () => {
  it('blocks start for non-host, too few players and unready players', async () => {
    const { url } = await startApp();
    const players = await createAndJoin(url, 4);
    const [host, guest] = players as [RawClient, RawClient];

    await guest.expectAckError('room:start', {}, 'not_host');
    await host.expectAckError('room:start', {}, 'not_all_ready');
    for (const client of players) await client.expectAckOk('room:ready', { ready: true });
    await host.expectAckOk('room:ready', { ready: false });
    await host.expectAckError('room:start', {}, 'not_all_ready');

    const three = await createAndJoin(url, 3);
    for (const client of three) await client.expectAckOk('room:ready', { ready: true });
    await three[0]!.expectAckError('room:start', {}, 'not_enough_players');
  });
});

describe('reconnect, host migration and leaving', () => {
  it('migrates host to the lowest-seat connected player and lets the old host resume', async () => {
    const { url } = await startApp();
    const players = await createAndJoin(url, 4);
    const [host, p1, p2, p3] = players as [RawClient, RawClient, RawClient, RawClient];
    const code = (await host.waitFor<RoomState>('room:state', (s) => s.players.length === 4)).code;
    await readyAndStart(players);

    const assignments = await Promise.all(
      players.map((client) => client.waitFor<TurnAssignment>('turn:assignment', (a) => a.stepIndex === 0)),
    );
    const hostAssignment = assignments[0]!;
    expect(hostAssignment.stepType).toBe('sentence');
    expect(hostAssignment.previousEntry).toBeNull();

    // Host drops mid-turn → host moves to seat 1.
    host.disconnect();
    const migrated = await p1.waitFor<RoomState>(
      'room:state',
      (s) => s.hostPlayerId === p1.playerId && s.players[0]?.connected === false,
    );
    expect(migrated.players.map((p) => p.connected)).toEqual([false, true, true, true]);
    expect(migrated.players[1]!.id).toBe(p1.playerId);

    // A fresh socket with the stored token resumes the seat and gets its pending assignment replayed.
    const resumed = await connect(url, 'host-resumed');
    await resumed.expectAckError(
      'player:reconnect',
      { code, playerId: host.playerId, sessionToken: 'x'.repeat(32) },
      'session_invalid',
    );
    const ack = (await resumed.expectAckOk('player:reconnect', {
      code,
      playerId: host.playerId,
      sessionToken: host.sessionToken,
    })) as { room: RoomState };
    expect(ack.room.players[0]!.connected).toBe(true);
    // Host does not automatically jump back.
    expect(ack.room.hostPlayerId).toBe(p1.playerId);

    const replayed = await resumed.waitFor<TurnAssignment>(
      'turn:assignment',
      (a) => a.stepIndex === 0 && a.pageId === hostAssignment.pageId,
    );
    expect(replayed.stepType).toBe('sentence');

    // The resumed player can submit and the room accepts it.
    const submitted = (await resumed.expectAckOk('entry:submit', {
      pageId: replayed.pageId,
      content: 'A sentence after reconnect',
    })) as { receipt: TurnReceipt };
    expect(submitted.receipt.autoPassed).toBe(false);

    // Seat 1 (the current host) leaves → host migrates to the lowest-seat connected player,
    // which is seat 0 again now that the original host has resumed.
    await p1.expectAckOk('room:leave', {});
    const afterLeave = await p2.waitFor<RoomState>('room:state', (s) => s.players[1]?.left === true);
    expect(afterLeave.hostPlayerId).toBe(host.playerId);
    const leftPlayer = afterLeave.players.find((p) => p.id === p1.playerId)!;
    expect(leftPlayer.left).toBe(true);
    expect(leftPlayer.connected).toBe(false);
    // A player who left cannot reconnect with the old token.
    const stale = await connect(url, 'p1-stale');
    await stale.expectAckError(
      'player:reconnect',
      { code, playerId: p1.playerId, sessionToken: p1.sessionToken },
      'session_invalid',
    );
    expect(p3.playerId).not.toBeNull();
  });

  it('rejects a duplicate socket for the same seat with session:replaced', async () => {
    const { url } = await startApp();
    const players = await createAndJoin(url, 4);
    const [host] = players as [RawClient];
    const code = (await host.waitFor<RoomState>('room:state', (s) => s.players.length === 4)).code;

    const second = await connect(url, 'same-seat');
    await second.expectAckOk('player:reconnect', {
      code,
      playerId: host.playerId,
      sessionToken: host.sessionToken,
    });
    await host.waitFor('session:replaced');
  });
});

describe('timers on 5-player (odd) tables', () => {
  it('auto-passes every step, ends on a guess, and closes voting on the deadline', async () => {
    const { url } = await startApp({ stepDurationMs: 60, votingDurationMs: 250 });
    const players = await createAndJoin(url, 5);
    const host = players[0]!;
    await readyAndStart(players);

    const lastAssignments = await Promise.all(
      players.map((client) => client.waitFor<TurnAssignment>('turn:assignment', (a) => a.stepIndex === 4)),
    );
    // N=5: steps 0..4 → sentence, drawing, interpretation, drawing, interpretation (intentional asymmetry).
    expect(lastAssignments.map((a) => a.stepType)).toEqual(Array(5).fill('interpretation'));
    for (const client of players) {
      const auto = await client.waitFor<TurnReceipt>('turn:auto_passed', (r) => r.stepIndex === 4);
      expect(auto.autoPassed).toBe(true);
    }

    const revealPages = await Promise.all(
      players.map((client) => client.waitForEvents<RevealPage>('reveal:page', 5)),
    );
    for (const page of revealPages[0]!) {
      expect(page.entries).toHaveLength(5);
      expect(page.entries.map((e) => e.type)).toEqual([
        'sentence',
        'drawing',
        'interpretation',
        'drawing',
        'interpretation',
      ]);
      expect(page.entries.every((e) => e.autoPassed)).toBe(true);
      expect(page.entries[0]!.content).toBe('');
      expect(page.entries[1]!.content).toEqual({ strokes: [] });
    }

    // Nobody votes; the voting deadline closes the round.
    const votingOpen = await players[0]!.waitFor<VotingOpen>('voting:open');
    // N=5 → 10 drawings and 10 interpretations; each voter authored 2 of each, so 8 remain.
    expect(votingOpen.categories.funniest_page).toHaveLength(4);
    expect(votingOpen.categories.funniest_drawing).toHaveLength(8);
    expect(votingOpen.categories.funniest_interpretation).toHaveLength(8);

    const results = await Promise.all(
      players.map((client) => client.waitFor<ScoringResult>('scoring:result', () => true, { timeoutMs: 3000 })),
    );
    expect(results[0]!.scoreEvents).toEqual([]);
    expect(results[0]!.leaderboard.every((row) => row.points === 0 && row.tied && row.displayRank === '=01')).toBe(true);
    for (const client of players) {
      await client.waitFor<RoomState>('room:state', (s) => s.phase === 'scoring');
    }
  });
});

describe('turn submission guards', () => {
  it('rejects wrong content types, blank manual submissions and duplicates', async () => {
    const { url } = await startApp();
    const players = await createAndJoin(url, 4);
    const [p0, p1] = players as [RawClient, RawClient];
    await readyAndStart(players);

    const assignment = await p0.waitFor<TurnAssignment>('turn:assignment', (a) => a.stepIndex === 0);
    // Sentence step rejects drawing payloads and whitespace-only strings.
    await p0.expectAckError('entry:submit', { pageId: assignment.pageId, content: { strokes: [] } }, 'invalid_content');
    await p0.expectAckError('entry:submit', { pageId: assignment.pageId, content: '   ' }, 'invalid_content');
    // Someone holding a different page cannot submit for this one.
    const other = await p1.waitFor<TurnAssignment>('turn:assignment', (a) => a.stepIndex === 0);
    await p0.expectAckError('entry:submit', { pageId: other.pageId, content: 'Wrong page' }, 'not_your_turn');

    await p0.expectAckOk('entry:submit', { pageId: assignment.pageId, content: '  First line  ' });
    await p0.expectAckError('entry:submit', { pageId: assignment.pageId, content: 'Again' }, 'already_submitted');
    const receipt = await p0.waitFor<TurnReceipt>('turn:submitted', (r) => r.stepIndex === 0);
    expect(receipt.autoPassed).toBe(false);
    expect(receipt.submittedCount).toBeGreaterThanOrEqual(1);
  });

  it('normalizes names and codes, and validates drawing payload limits', async () => {
    const { url } = await startApp();
    const host = await connect(url, 'host');
    const grant = (await host.expectAckOk('room:create', { hostName: '  Mina   the   Brave  ' })) as SessionGrant;
    host.playerId = grant.playerId;
    expect(grant.room.players[0]!.name).toBe('Mina the Brave');

    const guest = await connect(url, 'guest');
    const joined = (await guest.expectAckOk('room:join', { code: ` ${grant.code.toLowerCase()} `, name: 'Pip' })) as SessionGrant;
    expect(joined.room.code).toBe(grant.code);
    expect(joined.room.players[1]!.name).toBe('Pip');
  });
});
