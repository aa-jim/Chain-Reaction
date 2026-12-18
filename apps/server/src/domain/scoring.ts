import {
  CATEGORY_RULES,
  VOTING_CATEGORIES,
  type Ballot,
  type LeaderboardRow,
  type Player,
  type ScoreEvent,
  type VoteCategory,
} from '@exquisite-chain/shared-types';
import type { AuthoritativeRoom } from '../game/types.js';

interface TallyKey {
  pageId: string;
  entryStep?: number;
}

function keyOf(ballot: Ballot): string {
  return ballot.targetEntryStep === undefined
    ? `${ballot.targetPageId}`
    : `${ballot.targetPageId}:${ballot.targetEntryStep}`;
}

function recipientSeatFor(
  room: AuthoritativeRoom,
  category: VoteCategory,
  key: TallyKey,
): number | null {
  const page = room.pages.find((candidate) => candidate.id === key.pageId);
  if (!page) return null;
  const rule = CATEGORY_RULES[category];
  if (rule.recipient === 'page_owner') return page.ownerSeat;
  if (key.entryStep === undefined) return null;
  const entry = page.entries.find((candidate) => candidate.step === key.entryStep);
  return entry ? entry.authorSeat : null;
}

/**
 * Tallies every cast ballot. Missing ballots simply do not count (voting timeout).
 * Every candidate tied at the maximum (greater than zero) receives full points.
 */
export function tallyBallots(room: AuthoritativeRoom): ScoreEvent[] {
  const events: ScoreEvent[] = [];

  for (const category of VOTING_CATEGORIES) {
    const counts = new Map<string, { key: TallyKey; count: number }>();

    for (const ballot of room.ballots) {
      if (ballot.category !== category) continue;
      const key = keyOf(ballot);
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else {
        counts.set(key, {
          key: { pageId: ballot.targetPageId, ...(ballot.targetEntryStep !== undefined ? { entryStep: ballot.targetEntryStep } : {}) },
          count: 1,
        });
      }
    }

    const max = Math.max(0, ...Array.from(counts.values(), (item) => item.count));
    if (max === 0) continue;

    const winners = Array.from(counts.values())
      .filter((item) => item.count === max)
      .sort((a, b) =>
        a.key.pageId === b.key.pageId
          ? (a.key.entryStep ?? -1) - (b.key.entryStep ?? -1)
          : a.key.pageId.localeCompare(b.key.pageId),
      );

    for (const winner of winners) {
      const playerSeat = recipientSeatFor(room, category, winner.key);
      if (playerSeat === null) continue;
      events.push({
        playerSeat,
        category,
        points: CATEGORY_RULES[category].points,
        pageId: winner.key.pageId,
        ...(winner.key.entryStep !== undefined ? { targetEntryStep: winner.key.entryStep } : {}),
      });
    }
  }

  return events;
}

export function buildLeaderboard(players: Player[], scoreEvents: ScoreEvent[]): LeaderboardRow[] {
  const totals = new Map<number, number>();
  for (const player of players) totals.set(player.seat, 0);
  for (const event of scoreEvents) {
    totals.set(event.playerSeat, (totals.get(event.playerSeat) ?? 0) + event.points);
  }

  const sorted = [...players].sort((a, b) => {
    const diff = (totals.get(b.seat) ?? 0) - (totals.get(a.seat) ?? 0);
    return diff !== 0 ? diff : a.seat - b.seat;
  });

  return sorted.map((player) => {
    const points = totals.get(player.seat) ?? 0;
    const rank = sorted.filter((other) => (totals.get(other.seat) ?? 0) > points).length + 1;
    const tied = sorted.filter((other) => (totals.get(other.seat) ?? 0) === points).length > 1;
    return {
      rank,
      displayRank: `${tied ? '=' : ''}${String(rank).padStart(2, '0')}`,
      tied,
      playerId: player.id,
      name: player.name,
      seat: player.seat,
      points,
    };
  });
}

export function scoresBySeat(scoreEvents: ScoreEvent[]): Map<number, number> {
  const totals = new Map<number, number>();
  for (const event of scoreEvents) {
    totals.set(event.playerSeat, (totals.get(event.playerSeat) ?? 0) + event.points);
  }
  return totals;
}
