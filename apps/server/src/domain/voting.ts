import {
  VOTING_CATEGORIES,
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
  return eligibleVoterSeats(room).filter((seat) => isBallotComplete(room, seat)).length;
}

export function votingStatusForSeat(room: AuthoritativeRoom, seat: number): VotingSubmitted {
  const submittedCategories = submittedCategoriesForSeat(room, seat);
  return {
    submittedCategories,
    complete: submittedCategories.length === VOTING_CATEGORIES.length,
    ballotsReceived: countCompletedBallots(room),
    totalPlayers: eligibleVoterSeats(room).length,
  };
}

export function allEligibleVotersComplete(room: AuthoritativeRoom): boolean {
  const seats = eligibleVoterSeats(room);
  return seats.length > 0 && seats.every((seat) => isBallotComplete(room, seat));
}
