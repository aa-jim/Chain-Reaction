import {
  VOTING_CATEGORIES,
  type Ballot,
  type DrawingPayload,
  type DrawingCandidate,
  type Entry,
  type InterpretationCandidate,
  type Page,
  type PageCandidate,
  type PageFinalEntry,
  type VoteCategory,
  type VotingCandidates,
  type VotingSubmitted,
} from '@exquisite-chain/shared-types';
import type { AuthoritativeRoom } from '../game/types.js';

function asDrawing(entry: Entry): DrawingPayload {
  if (entry.type !== 'drawing' || typeof entry.content === 'string') {
    return { strokes: [] };
  }
  return entry.content;
}

function finalEntry(entry: Entry): PageFinalEntry {
  if (entry.type === 'drawing') {
    return { type: 'drawing', drawing: asDrawing(entry) };
  }
  return {
    type: entry.type,
    text: typeof entry.content === 'string' ? entry.content : '',
  };
}

function pageCandidate(page: Page): PageCandidate {
  const opening = page.entries.find((entry) => entry.step === 0);
  const final = page.entries[page.entries.length - 1] ?? opening;
  return {
    pageId: page.id,
    openingText: opening && typeof opening.content === 'string' ? opening.content : '',
    finalEntry: final ? finalEntry(final) : { type: 'sentence', text: '' },
  };
}

/**
 * Builds the eligible candidate pool for one voter (Flag 1 = hide own everywhere).
 * Page-level categories exclude the voter's own page; entry-level categories exclude
 * every entry authored by the voter, even on somebody else's page.
 */
export function buildVotingCandidates(room: AuthoritativeRoom, voterSeat: number): VotingCandidates {
  const pages = [...room.pages].sort((a, b) => a.ownerSeat - b.ownerSeat);

  const pageLevel = pages
    .filter((page) => page.ownerSeat !== voterSeat)
    .map((page) => pageCandidate(page));

  const drawings: DrawingCandidate[] = [];
  const interpretations: InterpretationCandidate[] = [];

  for (const page of pages) {
    const entries = [...page.entries].sort((a, b) => a.step - b.step);
    for (const entry of entries) {
      if (entry.authorSeat === voterSeat) continue;
      if (entry.type === 'drawing') {
        drawings.push({ pageId: page.id, entryStep: entry.step, drawing: asDrawing(entry) });
      } else if (entry.type === 'interpretation') {
        interpretations.push({
          pageId: page.id,
          entryStep: entry.step,
          text: typeof entry.content === 'string' ? entry.content : '',
        });
      }
    }
  }

  return {
    funniest_page: pageLevel,
    funniest_drawing: drawings,
    funniest_interpretation: interpretations,
    unexpected_transformation: pageLevel.map((candidate) => ({ ...candidate })),
  };
}

export function isEligibleBallotTarget(
  room: AuthoritativeRoom,
  voterSeat: number,
  category: VoteCategory,
  targetPageId: string,
  targetEntryStep?: number,
): boolean {
  const candidates = buildVotingCandidates(room, voterSeat);
  switch (category) {
    case 'funniest_page':
    case 'unexpected_transformation':
      return targetEntryStep === undefined && candidates[category].some((c) => c.pageId === targetPageId);
    case 'funniest_drawing':
      return (
        targetEntryStep !== undefined &&
        candidates.funniest_drawing.some(
          (c) => c.pageId === targetPageId && c.entryStep === targetEntryStep,
        )
      );
    case 'funniest_interpretation':
      return (
        targetEntryStep !== undefined &&
        candidates.funniest_interpretation.some(
          (c) => c.pageId === targetPageId && c.entryStep === targetEntryStep,
        )
      );
  }
}

/** Every seat in the round rotation — all of them must have a vote recorded
 *  (manual or auto-passed) before voting can complete. */
export function votingParticipantSeats(room: AuthoritativeRoom): number[] {
  return room.players.map((player) => player.seat).sort((a, b) => a - b);
}

/** Seats that can actively cast a vote (connected and not yet left). */
export function eligibleVoterSeats(room: AuthoritativeRoom): number[] {
  return room.players
    .filter((player) => !player.left)
    .map((player) => player.seat)
    .sort((a, b) => a - b);
}

export function submittedCategoriesForSeat(room: AuthoritativeRoom, seat: number): VoteCategory[] {
  return VOTING_CATEGORIES.filter((category) =>
    room.ballots.some((ballot) => ballot.voterSeat === seat && ballot.category === category),
  );
}

export function isBallotComplete(room: AuthoritativeRoom, seat: number): boolean {
  return submittedCategoriesForSeat(room, seat).length === VOTING_CATEGORIES.length;
}

export function countCompletedBallots(room: AuthoritativeRoom): number {
  return votingParticipantSeats(room).filter((seat) => isBallotComplete(room, seat)).length;
}

export function votingStatusForSeat(room: AuthoritativeRoom, seat: number): VotingSubmitted {
  const submittedCategories = submittedCategoriesForSeat(room, seat);
  return {
    submittedCategories,
    complete: submittedCategories.length === VOTING_CATEGORIES.length,
    ballotsReceived: countCompletedBallots(room),
    totalPlayers: votingParticipantSeats(room).length,
  };
}

export function allEligibleVotersComplete(room: AuthoritativeRoom): boolean {
  const seats = votingParticipantSeats(room);
  return seats.length > 0 && seats.every((seat) => isBallotComplete(room, seat));
}

/**
 * Generates auto-pass ballots for every unsubmitted category for a given seat.
 * Picks the first eligible candidate deterministically so a disconnected or
 * departed player's votes are still recorded instead of missing entirely.
 */
export function autoPassBallotsForSeat(
  room: AuthoritativeRoom,
  seat: number,
): Ballot[] {
  const candidates = buildVotingCandidates(room, seat);
  const existing = new Set(
    room.ballots
      .filter((b) => b.voterSeat === seat)
      .map((b) => b.category),
  );

  const ballots: Ballot[] = [];

  for (const category of VOTING_CATEGORIES) {
    if (existing.has(category)) continue;

    let targetPageId: string;
    let targetEntryStep: number | undefined;

    if (category === 'funniest_page' || category === 'unexpected_transformation') {
      const page = candidates[category][0];
      if (!page) continue;
      targetPageId = page.pageId;
    } else if (category === 'funniest_drawing') {
      const drawing = candidates.funniest_drawing[0];
      if (!drawing) continue;
      targetPageId = drawing.pageId;
      targetEntryStep = drawing.entryStep;
    } else if (category === 'funniest_interpretation') {
      const interpretation = candidates.funniest_interpretation[0];
      if (!interpretation) continue;
      targetPageId = interpretation.pageId;
      targetEntryStep = interpretation.entryStep;
    } else {
      continue;
    }

    ballots.push({
      voterSeat: seat,
      category,
      targetPageId,
      ...(targetEntryStep !== undefined ? { targetEntryStep } : {}),
    });
  }

  return ballots;
}
