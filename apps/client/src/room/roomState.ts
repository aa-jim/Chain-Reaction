import type {
  ErrorCode,
  RevealPage,
  RoomState,
  ScoringResult,
  TurnAssignment,
  TurnReceipt,
  VoteCategory,
  VotingOpen,
  VotingSubmitted,
} from '@exquisite-chain/shared-types';

/** How long an auto-pass receipt stays on screen even after the next step has begun. */
export const AUTO_RECEIPT_DWELL_MS = 1600;

export interface BallotChoice {
  pageId: string;
  entryStep?: number;
}

export interface RoomClientState {
  /** joining = first reconnect attempt in progress; ready = bound to the room; failed = seat could not be resumed. */
  gate: 'joining' | 'ready' | 'failed';
  failureCode: ErrorCode | null;
  /** True when the socket dropped after we were already in the room (overlay over the last screen). */
  reconnecting: boolean;
  /** True when another tab/window took over this seat. Terminal for this tab. */
  replaced: boolean;
  room: RoomState | null;
  assignment: TurnAssignment | null;
  receipt: TurnReceipt | null;
  receiptHoldUntil: number | null;
  revealPages: RevealPage[];
  votingOpen: VotingOpen | null;
  votingStatus: VotingSubmitted | null;
  scoring: ScoringResult | null;
  voteView: 'reveal' | 'ballot';
  scoreView: 'leaderboard' | 'reveal';
  /** Local record of this player's locked picks (the server never echoes ballot targets). */
  choices: Partial<Record<VoteCategory, BallotChoice>>;
}

export const initialRoomClientState: RoomClientState = {
  gate: 'joining',
  failureCode: null,
  reconnecting: false,
  replaced: false,
  room: null,
  assignment: null,
  receipt: null,
  receiptHoldUntil: null,
  revealPages: [],
  votingOpen: null,
  votingStatus: null,
  scoring: null,
  voteView: 'reveal',
  scoreView: 'leaderboard',
  choices: {},
};

export type RoomAction =
  | { type: 'gate-ready' }
  | { type: 'gate-failed'; code: ErrorCode }
  | { type: 'retry' }
  | { type: 'socket-lost' }
  | { type: 'replaced' }
  | { type: 'room-state'; state: RoomState }
  | { type: 'turn-assignment'; assignment: TurnAssignment }
  | { type: 'turn-receipt'; receipt: TurnReceipt; now: number }
  | { type: 'reveal-page'; page: RevealPage }
  | { type: 'voting-open'; voting: VotingOpen }
  | { type: 'voting-status'; status: VotingSubmitted }
  | { type: 'vote-choice'; category: VoteCategory; choice: BallotChoice }
  | { type: 'clear-vote-choice'; category: VoteCategory }
  | { type: 'scoring'; result: ScoringResult }
  | { type: 'vote-view'; view: 'reveal' | 'ballot' }
  | { type: 'score-view'; view: 'leaderboard' | 'reveal' };

function clearRoundTransient(state: RoomClientState): RoomClientState {
  return {
    ...state,
    assignment: null,
    receipt: null,
    receiptHoldUntil: null,
    revealPages: [],
    votingOpen: null,
    votingStatus: null,
    scoring: null,
    voteView: 'reveal',
    scoreView: 'leaderboard',
    choices: {},
  };
}

export function roomReducer(state: RoomClientState, action: RoomAction): RoomClientState {
  switch (action.type) {
    case 'gate-ready':
      return { ...state, gate: 'ready', failureCode: null, reconnecting: false };

    case 'gate-failed':
      return { ...state, gate: 'failed', failureCode: action.code, reconnecting: false };

    case 'retry':
      return { ...state, gate: 'joining', failureCode: null, reconnecting: false };

    case 'socket-lost':
      if (state.gate !== 'ready' || state.replaced) return state;
      return { ...state, reconnecting: true };

    case 'replaced':
      return { ...state, replaced: true, reconnecting: false };

    case 'room-state': {
      const next = action.state;
      const previous = state.room;
      const prevPhase = previous?.phase ?? null;

      if (next.phase === 'lobby') {
        if (prevPhase !== null && prevPhase !== 'lobby') {
          // Play again returns the room to the lobby: drop every round-scoped buffer.
          return { ...clearRoundTransient(state), room: next };
        }
        return { ...state, room: next };
      }

      if (next.phase === 'writing' || next.phase === 'chain') {
        const enteringRound = prevPhase === null || prevPhase === 'lobby';
        if (enteringRound) return { ...clearRoundTransient(state), room: next };
        return { ...state, room: next };
      }

      if (next.phase === 'voting') {
        if (prevPhase !== 'voting') {
          // Entering ballots from the chain: reveal pages, voting payload and status arrive next.
          return { ...clearRoundTransient(state), room: next };
        }
        return { ...state, room: next };
      }

      if (next.phase === 'scoring') {
        if (prevPhase !== 'scoring') {
          return {
            ...state,
            room: next,
            assignment: null,
            receipt: null,
            receiptHoldUntil: null,
            scoreView: 'leaderboard',
          };
        }
        return { ...state, room: next };
      }

      return { ...state, room: next };
    }

    case 'turn-assignment': {
      const assignment = action.assignment;
      // A new step replaces any receipt held for an older step (auto-pass dwell is evaluated at render time).
      const receipt = state.receipt && state.receipt.stepIndex === assignment.stepIndex ? null : state.receipt;
      return { ...state, assignment, receipt };
    }

    case 'turn-receipt': {
      const { receipt, now } = action;
      // A late duplicate (for example an ack arriving after the step already advanced for the
      // last submitter) must not clobber the next step's assignment or re-open an old receipt.
      const roomStep = state.room?.stepIndex ?? receipt.stepIndex;
      const advancedPast = Boolean(
        (state.assignment && state.assignment.stepIndex > receipt.stepIndex) ||
          roomStep > receipt.stepIndex,
      );
      if (advancedPast && !receipt.autoPassed) return state;
      if (advancedPast && state.assignment) return state;
      return {
        ...state,
        receipt,
        assignment:
          state.assignment && state.assignment.stepIndex === receipt.stepIndex
            ? null
            : state.assignment,
        receiptHoldUntil: receipt.autoPassed ? now + AUTO_RECEIPT_DWELL_MS : null,
      };
    }

    case 'reveal-page': {
      const page = action.page;
      const exists = state.revealPages.some((candidate) => candidate.pageId === page.pageId);
      const revealPages = exists
        ? state.revealPages.map((candidate) => (candidate.pageId === page.pageId ? page : candidate))
        : [...state.revealPages, page];
      revealPages.sort((a, b) => a.pageNumber - b.pageNumber);
      return { ...state, revealPages };
    }

    case 'voting-open':
      return { ...state, votingOpen: action.voting };

    case 'voting-status': {
      const status = action.status;
      const firstStatus = state.votingStatus === null;
      // A fresh connection whose player already completed all four ballots lands on the sealed screen.
      const voteView = firstStatus && status.complete ? 'ballot' : state.voteView;
      return { ...state, votingStatus: status, voteView };
    }

    case 'vote-choice':
      return {
        ...state,
        choices: { ...state.choices, [action.category]: action.choice },
      };

    case 'clear-vote-choice': {
      if (!(action.category in state.choices)) return state;
      const choices = { ...state.choices };
      delete choices[action.category];
      return { ...state, choices };
    }

    case 'scoring':
      return { ...state, scoring: action.result, scoreView: 'leaderboard' };

    case 'vote-view':
      return { ...state, voteView: action.view };

    case 'score-view':
      return { ...state, scoreView: action.view };

    default:
      return state;
  }
}

export type TurnView =
  | { kind: 'task'; assignment: TurnAssignment }
  | { kind: 'receipt'; receipt: TurnReceipt }
  | { kind: 'waiting' };

/**
 * Decides what a player sees during writing/chain:
 * - the current step's task, once their assignment has arrived;
 * - or a receipt (manual receipts stay until the step ends; auto-pass receipts hold briefly so
 *   screen 31 is readable even when the next step starts immediately).
 */
export function selectTurnView(state: RoomClientState, now: number): TurnView {
  const room = state.room;
  if (!room) return { kind: 'waiting' };
  const { receipt, assignment } = state;

  if (receipt) {
    if (receipt.stepIndex === room.stepIndex) return { kind: 'receipt', receipt };
    const holdActive =
      receipt.autoPassed && state.receiptHoldUntil !== null && now < state.receiptHoldUntil;
    if (holdActive) return { kind: 'receipt', receipt };
    const currentAssignment =
      assignment && assignment.stepIndex === room.stepIndex ? assignment : null;
    if (!receipt.autoPassed && !currentAssignment) return { kind: 'receipt', receipt };
  }

  if (assignment && assignment.stepIndex === room.stepIndex) {
    return { kind: 'task', assignment };
  }
  return { kind: 'waiting' };
}
