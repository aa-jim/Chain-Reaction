import { describe, expect, it } from 'vitest';
import type { Ballot, Page, Player } from '@exquisite-chain/shared-types';
import {
  blankContentForStep,
  countSubmittedAtStep,
  endsOnGuess,
  holderSeatForPage,
  ownerSeatForHolder,
  stepTypeCounts,
  stepTypeForStep,
} from '../src/domain/routing.js';
import { buildLeaderboard, tallyBallots } from '../src/domain/scoring.js';
import { buildVotingCandidates, isEligibleBallotTarget } from '../src/domain/voting.js';
import type { AuthoritativeRoom } from '../src/game/types.js';

function makePlayer(seat: number): Player {
  return {
    id: `p${seat}`,
    name: `Player ${seat}`,
    seat,
    connected: true,
    ready: true,
    score: 0,
    left: false,
    sessionTokenHash: 'x',
  };
}

function makeRoom(n: number, entriesPerPage = n): AuthoritativeRoom {
  const pages: Page[] = [];
  for (let owner = 0; owner < n; owner += 1) {
    const entries = [];
    for (let step = 0; step < entriesPerPage; step += 1) {
      const holder = holderSeatForPage(owner, step, n);
      const type = stepTypeForStep(step);
      entries.push({
        step,
        type,
        authorSeat: holder,
        content: type === 'drawing' ? { strokes: [{ color: 'ink' as const, width: 4 as const, points: [{ x: 1, y: 2, t: 0 }] }] } : `${type}-${owner}-${step}`,
        submittedAt: 0,
        autoPassed: false,
      });
    }
    pages.push({ id: `page-${owner}`, ownerSeat: owner, entries });
  }
  return {
    code: 'ABCDEF',
    phase: 'voting',
    players: Array.from({ length: n }, (_, seat) => makePlayer(seat)),
    pages,
    stepIndex: n - 1,
    totalSteps: n,
    hostPlayerId: 'p0',
    round: 1,
    deadline: 1000,
    ballots: [],
    createdAt: 0,
    updatedAt: 0,
  };
}

describe('routing math', () => {
  for (const n of [4, 5, 6]) {
    it(`rotates pages back to their owner after exactly ${n} steps`, () => {
      for (let owner = 0; owner < n; owner += 1) {
        expect(holderSeatForPage(owner, 0, n)).toBe(owner);
        expect(holderSeatForPage(owner, n - 1, n)).toBe((owner + n - 1) % n);
        expect(holderSeatForPage(owner, n, n)).toBe(owner);
        for (let step = 0; step < n; step += 1) {
          const holder = holderSeatForPage(owner, step, n);
          expect(ownerSeatForHolder(holder, step, n)).toBe(owner);
        }
      }
    });

    it(`assigns each step to every seat exactly once for N=${n}`, () => {
      for (let step = 0; step < n; step += 1) {
        const holders = Array.from({ length: n }, (_, owner) => holderSeatForPage(owner, step, n));
        expect(new Set(holders).size).toBe(n);
      }
    });
  }

  it('derives step types as sentence, then alternating drawing/interpretation', () => {
    expect([0, 1, 2, 3, 4, 5].map(stepTypeForStep)).toEqual([
      'sentence',
      'drawing',
      'interpretation',
      'drawing',
      'interpretation',
      'drawing',
    ]);
  });

  it('keeps the intentional odd/even asymmetry', () => {
    expect(endsOnGuess(4)).toBe(false);
    expect(endsOnGuess(5)).toBe(true);
    expect(endsOnGuess(6)).toBe(false);
    expect(stepTypeCounts(4)).toEqual({ sentences: 1, drawings: 2, interpretations: 1 });
    expect(stepTypeCounts(5)).toEqual({ sentences: 1, drawings: 2, interpretations: 2 });
    expect(stepTypeCounts(6)).toEqual({ sentences: 1, drawings: 3, interpretations: 2 });
  });

  it('uses blank placeholders for auto-passed entries', () => {
    expect(blankContentForStep('drawing')).toEqual({ strokes: [] });
    expect(blankContentForStep('sentence')).toBe('');
    expect(blankContentForStep('interpretation')).toBe('');
  });

  it('counts submitted entries for a step across pages', () => {
    const room = makeRoom(4, 0);
    room.pages[0]!.entries.push({
      step: 1,
      type: 'drawing',
      authorSeat: 1,
      content: { strokes: [] },
      submittedAt: 0,
      autoPassed: true,
    });
    expect(countSubmittedAtStep(room.pages, 1)).toBe(1);
    expect(countSubmittedAtStep(room.pages, 0)).toBe(0);
  });
});

describe('Flag 1 — hide own entries everywhere', () => {
  it('omits the voter page from page-level categories and own entries from entry-level categories', () => {
    const room = makeRoom(5);
    const candidates = buildVotingCandidates(room, 2);

    expect(candidates.funniest_page.map((candidate) => candidate.pageId).sort()).toEqual([
      'page-0',
      'page-1',
      'page-3',
      'page-4',
    ]);
    expect(candidates.unexpected_transformation.map((candidate) => candidate.pageId).sort()).toEqual([
      'page-0',
      'page-1',
      'page-3',
      'page-4',
    ]);
    // N=5 → steps 1 & 3 are drawings and steps 2 & 4 are interpretations: 10 of each in total.
    // Seat 2 authored one of each at every step (2 drawings, 2 interpretations), so 8 remain.
    expect(candidates.funniest_drawing).toHaveLength(8);
    expect(candidates.funniest_interpretation).toHaveLength(8);
  });

  it('never includes entries authored by the voter in entry-level candidates', () => {
    const room = makeRoom(4);
    for (let seat = 0; seat < 4; seat += 1) {
      const candidates = buildVotingCandidates(room, seat);
      for (const drawing of candidates.funniest_drawing) {
        const page = room.pages.find((candidate) => candidate.id === drawing.pageId)!;
        const entry = page.entries.find((candidate) => candidate.step === drawing.entryStep)!;
        expect(entry.authorSeat).not.toBe(seat);
      }
      for (const interpretation of candidates.funniest_interpretation) {
        const page = room.pages.find((candidate) => candidate.id === interpretation.pageId)!;
        const entry = page.entries.find((candidate) => candidate.step === interpretation.entryStep)!;
        expect(entry.authorSeat).not.toBe(seat);
      }
    }
  });

  it('rejects self-votes and owner-votes server-side', () => {
    const room = makeRoom(4);
    // Own page-level vote.
    expect(isEligibleBallotTarget(room, 0, 'funniest_page', 'page-0')).toBe(false);
    expect(isEligibleBallotTarget(room, 0, 'unexpected_transformation', 'page-0')).toBe(false);
    // Other page is eligible.
    expect(isEligibleBallotTarget(room, 0, 'funniest_page', 'page-1')).toBe(true);
    // Own drawing at step 1 on page 3 (holder = (3 + 1) % 4 = 0).
    expect(isEligibleBallotTarget(room, 0, 'funniest_drawing', 'page-3', 1)).toBe(false);
    // Someone else's drawing is eligible.
    expect(isEligibleBallotTarget(room, 0, 'funniest_drawing', 'page-1', 1)).toBe(true);
    // Page-level categories must not carry an entry step.
    expect(isEligibleBallotTarget(room, 0, 'funniest_page', 'page-1', 1)).toBe(false);
    // Entry-level categories require an entry step.
    expect(isEligibleBallotTarget(room, 0, 'funniest_drawing', 'page-1')).toBe(false);
    // Unknown targets are rejected.
    expect(isEligibleBallotTarget(room, 0, 'funniest_page', 'page-99')).toBe(false);
  });
});

describe('scoring', () => {
  it('gives every tied winner full points and produces shared-rank display', () => {
    const room = makeRoom(4);
    const ballots: Ballot[] = [
      // funniest_page: page-0 and page-1 tie at 2 votes each.
      { voterSeat: 0, category: 'funniest_page', targetPageId: 'page-1' },
      { voterSeat: 1, category: 'funniest_page', targetPageId: 'page-0' },
      { voterSeat: 2, category: 'funniest_page', targetPageId: 'page-0' },
      { voterSeat: 3, category: 'funniest_page', targetPageId: 'page-1' },
      // funniest_drawing: drawing at page-2 step 1 was authored by seat 3 → 3 votes.
      { voterSeat: 0, category: 'funniest_drawing', targetPageId: 'page-2', targetEntryStep: 1 },
      { voterSeat: 1, category: 'funniest_drawing', targetPageId: 'page-2', targetEntryStep: 1 },
      { voterSeat: 2, category: 'funniest_drawing', targetPageId: 'page-2', targetEntryStep: 1 },
      { voterSeat: 3, category: 'funniest_drawing', targetPageId: 'page-0', targetEntryStep: 1 },
      // funniest_interpretation: page-3 step 2 authored by seat 1 ((3+2)%4=1) → 3 votes.
      { voterSeat: 0, category: 'funniest_interpretation', targetPageId: 'page-3', targetEntryStep: 2 },
      { voterSeat: 1, category: 'funniest_interpretation', targetPageId: 'page-0', targetEntryStep: 2 },
      { voterSeat: 2, category: 'funniest_interpretation', targetPageId: 'page-3', targetEntryStep: 2 },
      { voterSeat: 3, category: 'funniest_interpretation', targetPageId: 'page-3', targetEntryStep: 2 },
      // unexpected_transformation: page-2 gets 3 votes.
      { voterSeat: 0, category: 'unexpected_transformation', targetPageId: 'page-2' },
      { voterSeat: 1, category: 'unexpected_transformation', targetPageId: 'page-2' },
      { voterSeat: 2, category: 'unexpected_transformation', targetPageId: 'page-0' },
      { voterSeat: 3, category: 'unexpected_transformation', targetPageId: 'page-2' },
    ];
    room.ballots = ballots;

    const events = tallyBallots(room);
    expect(events).toEqual(
      expect.arrayContaining([
        { playerSeat: 0, category: 'funniest_page', points: 2, pageId: 'page-0' },
        { playerSeat: 1, category: 'funniest_page', points: 2, pageId: 'page-1' },
        { playerSeat: 3, category: 'funniest_drawing', points: 1, pageId: 'page-2', targetEntryStep: 1 },
        { playerSeat: 1, category: 'funniest_interpretation', points: 1, pageId: 'page-3', targetEntryStep: 2 },
        { playerSeat: 2, category: 'unexpected_transformation', points: 1, pageId: 'page-2' },
      ]),
    );
    expect(events).toHaveLength(5);

    const leaderboard = buildLeaderboard(room.players, events);
    // seat1: 2 + 1 = 3 · seat0: 2 · seat2: 1 · seat3: 1 (tied for third)
    expect(leaderboard.map((row) => [row.seat, row.points, row.displayRank, row.tied])).toEqual([
      [1, 3, '01', false],
      [0, 2, '02', false],
      [2, 1, '=03', true],
      [3, 1, '=03', true],
    ]);
  });

  it('handles an all-zero leaderboard and ignores unattributed targets', () => {
    const room = makeRoom(4);
    const leaderboard = buildLeaderboard(room.players, []);
    expect(leaderboard.every((row) => row.tied && row.displayRank === '=01' && row.points === 0)).toBe(true);

    room.ballots = [{ voterSeat: 0, category: 'funniest_page', targetPageId: 'missing' }];
    expect(tallyBallots(room)).toEqual([]);
  });

  it('does not award points when there are no votes in a category', () => {
    const room = makeRoom(4);
    expect(tallyBallots(room)).toEqual([]);
  });
});
