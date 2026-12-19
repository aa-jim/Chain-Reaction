import {
  MAX_PLAYERS,
  type Entry,
  type LeaderboardRow,
  type RevealPage,
  type RoomState,
  type ScoreEvent,
  type ScoringResult,
  type TurnAssignment,
  type TurnReceipt,
  type VisibleEntry,
  type VotingOpen,
} from '@exquisite-chain/shared-types';
import type { AuthoritativeRoom } from '../game/types.js';
import {
  countSubmittedAtStep,
  pageForHolder,
  stepTypeForStep,
} from './routing.js';
import {
  buildVotingCandidates,
  countCompletedBallots,
  votingParticipantSeats,
} from './voting.js';

function clone<T>(value: T): T {
  return structuredClone(value);
}

/** Safe public room projection. Never includes pages, entries, ballots or token hashes. */
export function toRoomState(room: AuthoritativeRoom): RoomState {
  const inStepPhase = room.phase === 'writing' || room.phase === 'chain';
  const engaged = room.phase !== 'lobby';
  return {
    code: room.code,
    phase: room.phase,
    players: room.players
      .slice()
      .sort((a, b) => a.seat - b.seat)
      .map((player) => ({
        id: player.id,
        name: player.name,
        seat: player.seat,
        connected: player.connected,
        ready: player.ready,
        score: player.score,
        left: player.left,
      })),
    stepIndex: room.stepIndex,
    totalSteps: room.totalSteps,
    deadline: room.deadline,
    hostPlayerId: room.hostPlayerId,
    progress: {
      submittedCount: inStepPhase ? countSubmittedAtStep(room.pages, room.stepIndex) : engaged ? room.totalSteps : 0,
      totalPlayers: engaged ? (room.phase === 'voting' || room.phase === 'scoring' ? votingParticipantSeats(room).length : room.totalSteps) : room.players.length,
      ballotsReceived: room.phase === 'voting' || room.phase === 'scoring' ? countCompletedBallots(room) : 0,
    },
    round: room.round,
    maxPlayers: MAX_PLAYERS,
  };
}

function visibleEntry(entry: Entry): VisibleEntry {
  return {
    step: entry.step,
    type: entry.type,
    content: clone(entry.content),
  };
}

/**
 * The ONLY turn history a player receives during writing/chain:
 * the page they now hold and its single most recent entry (or null for the opening line).
 */
export function toTurnAssignmentForSeat(room: AuthoritativeRoom, seat: number): TurnAssignment | null {
  const page = pageForHolder(room.pages, seat, room.stepIndex, room.totalSteps);
  if (!page) return null;
  const last = page.entries[page.entries.length - 1];
  return {
    pageId: page.id,
    stepIndex: room.stepIndex,
    stepType: stepTypeForStep(room.stepIndex),
    previousEntry: last ? visibleEntry(last) : null,
  };
}

export function toTurnReceiptForSeat(
  room: AuthoritativeRoom,
  seat: number,
  autoPassed: boolean,
): TurnReceipt | null {
  const page = pageForHolder(room.pages, seat, room.stepIndex, room.totalSteps);
  if (!page) return null;
  return {
    pageId: page.id,
    stepIndex: room.stepIndex,
    stepType: stepTypeForStep(room.stepIndex),
    autoPassed,
    submittedCount: countSubmittedAtStep(room.pages, room.stepIndex),
    totalPlayers: room.totalSteps,
  };
}

export function toRevealPage(page: AuthoritativeRoom['pages'][number], pageNumber: number): RevealPage {
  return {
    pageId: page.id,
    ownerSeat: page.ownerSeat,
    pageNumber,
    entries: clone(
      page.entries
        .slice()
        .sort((a, b) => a.step - b.step),
    ),
  };
}

export function toRevealPages(room: AuthoritativeRoom): RevealPage[] {
  return room.pages
    .slice()
    .sort((a, b) => a.ownerSeat - b.ownerSeat)
    .map((page, index) => toRevealPage(page, index + 1));
}

/** Per-recipient voting payload. Contains only this voter's eligible candidates. */
export function toVotingOpen(room: AuthoritativeRoom, seat: number, votingDurationMs: number): VotingOpen {
  return {
    deadline: room.deadline ?? 0,
    votingDurationMs,
    categories: clone(buildVotingCandidates(room, seat)),
  };
}

export function toScoringResult(
  room: AuthoritativeRoom,
  scoreEvents: ScoreEvent[],
  leaderboard: LeaderboardRow[],
): ScoringResult {
  return {
    scoreEvents: clone(scoreEvents),
    leaderboard: clone(leaderboard),
    hostPlayerId: room.hostPlayerId,
    round: room.round,
    totalSteps: room.totalSteps,
  };
}
