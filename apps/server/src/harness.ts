import assert from 'node:assert/strict';
import {
  VOTING_CATEGORIES,
  type DrawingPayload,
  type Entry,
  type EntryContent,
  type EntryType,
  type LeaderboardRow,
  type RevealPage,
  type RoomState,
  type ScoringResult,
  type SessionGrant,
  type TurnAssignment,
  type TurnReceipt,
  type VoteCategory,
  type VotingOpen,
  type VotingSubmitted,
} from '@exquisite-chain/shared-types';
import { createApp } from './app.js';
import { RawClient } from './testing/client.js';

/**
 * Raw-socket full-game harness (Phase 1 gate).
 *
 *   4 players → lobby → ready → start → writing/chain (4 steps)
 *   → one forced timeout (auto-pass) → reveal + voting:open together
 *   → self-vote rejection checks → all ballots → forced tie
 *   → scoring with shared ranks.
 *
 * Run with `npm run harness`. Set SERVER_URL to target an external server.
 */

const STEP_DURATION_MS = 700;
const NAMES = ['Mina', 'Pip', 'Theo', 'Juno'];

const drawing = (seed: number): DrawingPayload => ({
  strokes: [
    {
      color: 'ink',
      width: 4,
      points: [
        { x: 100 + seed * 10, y: 100, t: 0 },
        { x: 180 + seed * 10, y: 160, t: 20 },
      ],
    },
  ],
});

const blank = (type: EntryType): EntryContent => (type === 'drawing' ? { strokes: [] } : '');

async function main(): Promise<void> {
  let app: Awaited<ReturnType<typeof createApp>> | null = null;
  let url = process.env.SERVER_URL ?? '';
  if (!url) {
    app = await createApp({
      config: {
        port: 0,
        stepDurationMs: STEP_DURATION_MS,
        votingDurationMs: 10_000,
        warningSeconds: 0,
      },
    });
    await app.start();
    const address = app.httpServer.address();
    assert(address && typeof address === 'object', 'server should expose a port');
    url = `http://localhost:${address.port}`;
  }

  const clients: RawClient[] = [];
  try {
    console.log(`[harness] server: ${url}`);
    for (const name of NAMES) clients.push(await RawClient.connect(url, name));
    const [host, ...others] = clients as [RawClient, ...RawClient[]];

    // --- Lobby: create + join ------------------------------------------------
    const grant = (await host.expectAckOk('room:create', { hostName: NAMES[0] })) as SessionGrant;
    host.playerId = grant.playerId;
    host.sessionToken = grant.sessionToken;
    const code = grant.code;
    const seats = [host.playerId];

    for (const [index, client] of others.entries()) {
      const joined = (await client.expectAckOk('room:join', { code, name: NAMES[index + 1] })) as SessionGrant;
      client.playerId = joined.playerId;
      client.sessionToken = joined.sessionToken;
      seats.push(joined.playerId);
    }
    console.log(`[harness] room ${code} created with ${clients.length} players`);

    for (const client of clients) {
      const state = await client.waitFor<RoomState>('room:state', (s) => s.players.length === 4);
      assert.equal(state.phase, 'lobby');
      assert.equal(state.hostPlayerId, host.playerId);
      assert.equal(state.code, code);
      assert.equal(state.players.length, 4);
      assert.deepEqual(state.players.map((p) => p.seat), [0, 1, 2, 3]);
    }
    assert.equal(
      JSON.stringify(clients[0]!.history).includes('sessionTokenHash'),
      false,
      'token hashes must never be sent',
    );

    // Ready up and start.
    for (const client of clients) await client.expectAckOk('room:ready', { ready: true });
    const started = (await host.expectAckOk('room:start', {})) as { room: RoomState };
    assert.equal(started.room.phase, 'writing');
    assert.equal(started.room.totalSteps, 4);

    for (const client of clients) {
      const state = await client.waitFor<RoomState>('room:state', (s) => s.phase === 'writing');
      assert.equal(state.deadline !== null, true);
    }

    // --- Four lockstep steps (step 1 forced timeout) -------------------------
    const TIMEOUT_STEP = 1;
    const TIMEOUT_HOLDER_SEAT = 3;
    const expectedTypes: EntryType[] = ['sentence', 'drawing', 'interpretation', 'drawing'];
    const pageHistory = new Map<string, Entry[]>();
    const submittedBySeat = new Map<number, EntryContent>();
    let revealMarks = clients.map(() => 0);

    for (let step = 0; step < 4; step += 1) {
      // Assignments can be recorded before the loop reaches this step, so search from 0.
      const assignments = await Promise.all(
        clients.map((client) =>
          client.waitFor<TurnAssignment>('turn:assignment', (a) => a.stepIndex === step),
        ),
      );

      // Folding: each assignment exposes only the page id, step type and the single previous entry.
      assignments.forEach((assignment, seat) => {
        assert.equal(assignment.stepType, expectedTypes[step], `seat ${seat} step ${step} type`);
        const history = pageHistory.get(assignment.pageId) ?? [];
        if (step === 0) {
          assert.equal(assignment.previousEntry, null);
        } else {
          const last = history[history.length - 1]!;
          assert.ok(assignment.previousEntry, 'previousEntry must exist after step 0');
          assert.equal(assignment.previousEntry.step, step - 1);
          assert.equal(assignment.previousEntry.type, last.type);
          assert.deepEqual(assignment.previousEntry.content, last.content);
        }
      });

      // Every page is held by exactly one player at this step; no page repeats.
      assert.equal(new Set(assignments.map((a) => a.pageId)).size, 4);

      for (let seat = 0; seat < 4; seat += 1) {
        const client = clients[seat]!;
        const assignment = assignments[seat]!;
        const type = expectedTypes[step]!;
        if (step === TIMEOUT_STEP && seat === TIMEOUT_HOLDER_SEAT) continue;

        const content: EntryContent =
          type === 'sentence'
            ? `Opening line from ${NAMES[seat]}`
            : type === 'interpretation'
              ? `Guess by ${NAMES[seat]} at step ${step}`
              : drawing(step + seat);
        const ack = (await client.expectAckOk('entry:submit', {
          pageId: assignment.pageId,
          content,
        })) as { receipt: TurnReceipt };
        assert.equal(ack.receipt.autoPassed, false);
        assert.equal(ack.receipt.stepIndex, step);
        assert.equal(ack.receipt.pageId, assignment.pageId);
        submittedBySeat.set(seat, content);
      }

      if (step === TIMEOUT_STEP) {
        const waiter = clients[TIMEOUT_HOLDER_SEAT]!;
        const receipt = await waiter.waitFor<TurnReceipt>(
          'turn:auto_passed',
          (r) => r.stepIndex === TIMEOUT_STEP,
        );
        assert.equal(receipt.autoPassed, true);
        assert.equal(receipt.stepIndex, TIMEOUT_STEP);
        assert.equal(receipt.stepType, 'drawing');
        assert.equal(receipt.submittedCount, 4);
        console.log('[harness] forced timeout: auto-pass receipt received for seat 3');
        // The timed-out player never submitted manually.
        const manualAtTimeout = waiter
          .eventsSince(0, 'turn:submitted')
          .filter((e) => (e.payload as TurnReceipt).stepIndex === TIMEOUT_STEP);
        assert.equal(manualAtTimeout.length, 0);
      }

      // Fold the step's results into the harness's private oracle.
      for (let seat = 0; seat < 4; seat += 1) {
        const assignment = assignments[seat]!;
        const history = pageHistory.get(assignment.pageId) ?? [];
        const autoPassed = step === TIMEOUT_STEP && seat === TIMEOUT_HOLDER_SEAT;
        history.push({
          step,
          type: expectedTypes[step]!,
          authorSeat: seat,
          content: autoPassed ? blank(expectedTypes[step]!) : submittedBySeat.get(seat)!,
          submittedAt: 0,
          autoPassed,
        });
        pageHistory.set(assignment.pageId, history);
      }

      // No reveal/voting data may arrive before the chain is complete.
      if (step < 3) {
        for (const client of clients) {
          assert.equal(client.eventsSince(0, 'reveal:page').length, 0);
          assert.equal(client.eventsSince(0, 'voting:open').length, 0);
        }
      }
    }

    // --- Chain complete: reveal pages + voting:open arrive together ----------
    revealMarks = clients.map(() => 0);
    const revealsByClient = await Promise.all(
      clients.map(async (client) => {
        await client.waitFor<RoomState>('room:state', (s) => s.phase === 'voting');
        const pages = await client.waitForEvents<RevealPage>('reveal:page', 4);
        const voting = await client.waitFor<VotingOpen>('voting:open');
        return { pages, voting };
      }),
    );
    console.log('[harness] reveal:page ×4 and voting:open delivered together for every player');

    const referencePages = revealsByClient[0]!.pages;
    assert.equal(referencePages.length, 4);
    assert.ok(seats.length === 4);
    const pageIdByOwnerSeat = new Map<number, string>();
    for (const page of referencePages) {
      pageIdByOwnerSeat.set(page.ownerSeat, page.pageId);
      assert.equal(page.entries.length, 4);
      assert.deepEqual(page.entries.map((entry) => entry.step), [0, 1, 2, 3]);
      assert.deepEqual(page.entries.map((entry) => entry.type), expectedTypes);
      for (const entry of page.entries) {
        const oracle = pageHistory.get(page.pageId)!.find((item) => item.step === entry.step)!;
        assert.equal(entry.autoPassed, oracle.autoPassed);
        assert.equal(entry.authorSeat, oracle.authorSeat);
        assert.deepEqual(entry.content, oracle.content);
      }
    }
    // For N=4, owner seat 2's page was held by seat 3 at step 1 → blank auto-passed.
    const timedOutPage = referencePages.find((page) => page.ownerSeat === 2)!;
    assert.equal(timedOutPage.entries[1]!.autoPassed, true);
    assert.deepEqual(timedOutPage.entries[1]!.content, { strokes: [] });
    assert.equal(
      referencePages.filter((page) => page.entries.some((entry) => entry.autoPassed)).length,
      1,
    );

    // Reveal pages are identical for everyone, and voting payloads are recipient-specific.
    for (let seat = 0; seat < 4; seat += 1) {
      const clientView = revealsByClient[seat]!;
      assert.deepEqual(
        clientView.pages.map((p) => p.pageId).sort(),
        referencePages.map((p) => p.pageId).sort(),
      );
      assert.ok(clientView.voting.deadline > Date.now());

      const ownPageId = pageIdByOwnerSeat.get(seat)!;
      const { categories } = clientView.voting;
      assert.deepEqual(Object.keys(categories).sort(), [...VOTING_CATEGORIES].sort());

      // Flag 1: page-level categories exclude the voter's own page entirely.
      for (const category of ['funniest_page', 'unexpected_transformation'] as const) {
        const ids = categories[category].map((c) => c.pageId);
        assert.equal(ids.length, 3);
        assert.equal(ids.includes(ownPageId), false, `seat ${seat}: own page leaked in ${category}`);
        for (const candidate of categories[category]) {
          assert.equal('ownerSeat' in candidate, false);
          assert.equal('authorSeat' in candidate, false);
        }
      }
      // Entry-level categories exclude every entry authored by the voter.
      assert.equal(categories.funniest_drawing.length, 6);
      for (const candidate of categories.funniest_drawing) {
        const page = referencePages.find((p) => p.pageId === candidate.pageId)!;
        const entry = page.entries.find((e) => e.step === candidate.entryStep)!;
        assert.notEqual(entry.authorSeat, seat, `seat ${seat}: own drawing leaked`);
      }
      assert.equal(categories.funniest_interpretation.length, 3);
      for (const candidate of categories.funniest_interpretation) {
        const page = referencePages.find((p) => p.pageId === candidate.pageId)!;
        const entry = page.entries.find((e) => e.step === candidate.entryStep)!;
        assert.notEqual(entry.authorSeat, seat, `seat ${seat}: own interpretation leaked`);
      }
      // Excluded content must be absent from the raw wire payload, not just hidden in UI.
      const raw = JSON.stringify(clientView.voting);
      assert.equal(raw.includes(`"authorSeat"`), false);
      assert.equal(raw.includes(`"ownerSeat"`), false);
    }
    console.log('[harness] Flag 1 verified: voting:open is per-recipient with own entries omitted');

    // --- Ballot eligibility checks ------------------------------------------
    const pageOf = (ownerSeat: number): string => pageIdByOwnerSeat.get(ownerSeat)!;
    const c0 = clients[0]!;
    await c0.expectAckError(
      'vote:submit',
      { category: 'funniest_page', targetPageId: pageOf(0) },
      'vote_not_allowed',
    );
    await c0.expectAckError(
      'vote:submit',
      { category: 'unexpected_transformation', targetPageId: pageOf(0) },
      'vote_not_allowed',
    );
    // Seat 0 authored the drawing at step 1 on page of owner seat 3.
    await c0.expectAckError(
      'vote:submit',
      { category: 'funniest_drawing', targetPageId: pageOf(3), targetEntryStep: 1 },
      'vote_not_allowed',
    );
    // Entry-level category without targetEntryStep.
    await c0.expectAckError(
      'vote:submit',
      { category: 'funniest_drawing', targetPageId: pageOf(1) },
      'vote_not_allowed',
    );
    console.log('[harness] self-vote and owner-vote ballots rejected server-side');

    // --- Cast ballots: forced tie on funniest_page --------------------------
    // funniest_page: owners 0 and 1 each receive 2 votes.
    // funniest_drawing: seat 2's drawing on owner 1's page gets 3 votes (seats 0,1,3).
    // funniest_interpretation: seat 0's interpretation on owner 2's page gets 3 votes.
    // unexpected_transformation: owner 2's page gets 3 votes (seats 0,1,3).
    const ballots: Record<number, Record<VoteCategory, { targetPageId: string; targetEntryStep?: number }>> = {
      0: {
        funniest_page: { targetPageId: pageOf(1) },
        funniest_drawing: { targetPageId: pageOf(1), targetEntryStep: 1 },
        // Seat 0's own interpretation lives on owner 2's page, so they vote for owner 3's instead.
        funniest_interpretation: { targetPageId: pageOf(3), targetEntryStep: 2 },
        unexpected_transformation: { targetPageId: pageOf(2) },
      },
      1: {
        funniest_page: { targetPageId: pageOf(0) },
        funniest_drawing: { targetPageId: pageOf(1), targetEntryStep: 1 },
        funniest_interpretation: { targetPageId: pageOf(2), targetEntryStep: 2 },
        unexpected_transformation: { targetPageId: pageOf(2) },
      },
      2: {
        funniest_page: { targetPageId: pageOf(0) },
        funniest_drawing: { targetPageId: pageOf(3), targetEntryStep: 1 },
        funniest_interpretation: { targetPageId: pageOf(2), targetEntryStep: 2 },
        unexpected_transformation: { targetPageId: pageOf(0) },
      },
      3: {
        funniest_page: { targetPageId: pageOf(1) },
        funniest_drawing: { targetPageId: pageOf(1), targetEntryStep: 1 },
        funniest_interpretation: { targetPageId: pageOf(2), targetEntryStep: 2 },
        unexpected_transformation: { targetPageId: pageOf(2) },
      },
    };

    // Cast ballots one voter at a time so progress counters can be asserted.
    for (let seat = 0; seat < 4; seat += 1) {
      const client = clients[seat]!;
      for (const category of VOTING_CATEGORIES) {
        const ballot = ballots[seat]![category];
        const ack = (await client.expectAckOk('vote:submit', { category, ...ballot })) as {
          voting: VotingSubmitted;
        };
        assert.ok(ack.voting.submittedCategories.includes(category));
        assert.equal(ack.voting.totalPlayers, 4);
      }
      const status = await client.waitFor<VotingSubmitted>(
        'voting:submitted',
        (s) => s.complete && s.ballotsReceived === seat + 1,
      );
      assert.equal(status.complete, true);
      assert.equal(status.ballotsReceived, seat + 1);
      assert.equal(status.submittedCategories.length, 4);
    }
    await c0.expectAckError(
      'vote:submit',
      { category: 'funniest_page', targetPageId: pageOf(2) },
      'wrong_phase',
    );

    // --- Scoring -------------------------------------------------------------
    const results = await Promise.all(clients.map((client) => client.waitFor<ScoringResult>('scoring:result')));
    const result = results[0]!;
    for (const other of results) assert.deepEqual(other, result);

    assert.equal(result.hostPlayerId, host.playerId);
    assert.equal(result.round, 1);
    assert.equal(result.totalSteps, 4);

    const expectedLeaderboard: Array<[string, number, string]> = [
      [NAMES[0]!, 3, '01'],
      [NAMES[1]!, 2, '=02'],
      [NAMES[2]!, 2, '=02'],
      [NAMES[3]!, 0, '04'],
    ];
    assert.deepEqual(
      result.leaderboard.map((row) => [row.name, row.points, row.displayRank] as [string, number, string]),
      expectedLeaderboard,
    );
    // Shared-rank flag consistent with displayRank.
    assert.deepEqual(result.leaderboard.map((row) => row.tied), [false, true, true, false]);
    assert.equal(
      result.scoreEvents.filter((event) => event.category === 'funniest_page').length,
      2,
      'both tied page winners receive full points',
    );
    assert.equal(
      result.scoreEvents.every((event) => event.points === (event.category === 'funniest_page' ? 2 : 1)),
      true,
    );

    for (const client of clients) {
      const finalState = await client.waitFor<RoomState>(
        'room:state',
        (s) => s.phase === 'scoring',
      );
      assert.equal(finalState.deadline, null);
      assert.deepEqual(
        finalState.players.map((p) => p.score),
        [3, 2, 2, 0],
      );
    }

    // --- Wire-level secrecy assertions --------------------------------------
    for (const client of clients) {
      for (const { event, payload } of client.history) {
        const raw = JSON.stringify(payload ?? null);
        assert.equal(raw.includes('sessionTokenHash'), false, `${event} leaked token hash`);
        assert.equal(raw.includes('"ballots"'), false, `${event} leaked ballots`);
        if (event === 'turn:assignment') {
          const assignment = payload as TurnAssignment;
          assert.equal('entries' in assignment && Array.isArray((assignment as unknown as { entries?: unknown[] }).entries), false);
          assert.equal(
            Object.keys(assignment).sort().join(','),
            'pageId,previousEntry,stepIndex,stepType',
          );
        }
        if (event === 'turn:submitted' || event === 'turn:auto_passed') {
          assert.deepEqual(Object.keys(payload as object).sort(), [
            'autoPassed',
            'pageId',
            'stepIndex',
            'stepType',
            'submittedCount',
            'totalPlayers',
          ]);
        }
      }
    }

    console.log('[harness] leaderboard:');
    for (const row of result.leaderboard) {
      console.log(`  ${row.displayRank}  ${row.name.padEnd(6)} ${row.points} pts`);
    }
    console.log('[harness] PASS — full 4-player game completed with forced timeout, forced tie and hidden own entries');
  } finally {
    for (const client of clients) client.disconnect();
    if (app) await app.close();
  }
}

main().catch((error) => {
  console.error('[harness] FAIL', error);
  process.exitCode = 1;
});
