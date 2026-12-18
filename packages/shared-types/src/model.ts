import type { VoteCategory } from './constants.js';

export type RoomPhase = 'lobby' | 'writing' | 'chain' | 'reveal' | 'voting' | 'scoring';
export type EntryType = 'sentence' | 'drawing' | 'interpretation';
export type InkColor = 'ink' | 'tomato' | 'leaf' | 'ochre' | 'chalk';
export type BrushWidth = 2 | 4 | 8 | 14;

export interface StrokePoint {
  x: number;
  y: number;
  t: number;
}

export interface Stroke {
  color: InkColor;
  width: BrushWidth;
  points: StrokePoint[];
}

export interface DrawingPayload {
  strokes: Stroke[];
}

export type EntryContent = string | DrawingPayload;

/** A single contribution to a page. Server-side only until reveal. */
export interface Entry {
  step: number;
  type: EntryType;
  authorSeat: number;
  content: EntryContent;
  submittedAt: number;
  autoPassed: boolean;
}

/** Authoritative page. Never send this to a client as-is. */
export interface Page {
  id: string;
  ownerSeat: number;
  entries: Entry[];
}

/** Authoritative player record. `sessionTokenHash` never leaves the server. */
export interface Player {
  id: string;
  name: string;
  seat: number;
  connected: boolean;
  ready: boolean;
  score: number;
  left: boolean;
  sessionTokenHash: string;
}

/** A ballot as stored by the server. Never revealed until scoring is complete. */
export interface Ballot {
  voterSeat: number;
  category: VoteCategory;
  targetPageId: string;
  targetEntryStep?: number;
}

export interface ScoreEvent {
  playerSeat: number;
  category: VoteCategory;
  points: number;
  pageId: string;
  targetEntryStep?: number;
}

export interface LeaderboardRow {
  rank: number;
  /** Shared-rank display, e.g. "01", "=02", "=04". */
  displayRank: string;
  tied: boolean;
  playerId: string;
  name: string;
  seat: number;
  points: number;
}

// ---------------------------------------------------------------------------
// Wire projections (safe to send to clients)
// ---------------------------------------------------------------------------

export interface PlayerView {
  id: string;
  name: string;
  seat: number;
  connected: boolean;
  ready: boolean;
  score: number;
  /** True if the player voluntarily left mid-game; their seat stays in the rotation as auto-pass. */
  left: boolean;
}

export interface RoomProgress {
  /** Entries received for the current step (manual + auto-passed). */
  submittedCount: number;
  totalPlayers: number;
  /** Players who have locked all four ballots in the current voting round. */
  ballotsReceived: number;
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  players: PlayerView[];
  /** Current global step, 0-based. */
  stepIndex: number;
  /** Total steps in one round (= number of seats in the round). */
  totalSteps: number;
  /** Absolute epoch-ms deadline for the current step or voting round, null when untimed. */
  deadline: number | null;
  hostPlayerId: string;
  progress: RoomProgress;
  round: number;
  maxPlayers: number;
}

/** The only previous history a player may ever see during writing/chain. */
export interface VisibleEntry {
  step: number;
  type: EntryType;
  content: EntryContent;
}

export interface TurnAssignment {
  pageId: string;
  stepIndex: number;
  stepType: EntryType;
  previousEntry: VisibleEntry | null;
}

export interface TurnReceipt {
  pageId: string;
  stepIndex: number;
  stepType: EntryType;
  autoPassed: boolean;
  submittedCount: number;
  totalPlayers: number;
}

export interface TurnTimeoutWarning {
  secondsLeft: number;
  deadline: number;
}

export interface RevealPage {
  pageId: string;
  ownerSeat: number;
  pageNumber: number;
  entries: Entry[];
}

// Voting: own ineligible pages/entries are omitted per recipient (Flag 1 = hide everywhere).

export type PageFinalEntry =
  | { type: 'sentence'; text: string }
  | { type: 'interpretation'; text: string }
  | { type: 'drawing'; drawing: DrawingPayload };

/** Candidate for the two page-level categories. Contains no author identity. */
export interface PageCandidate {
  pageId: string;
  openingText: string;
  finalEntry: PageFinalEntry;
}

export interface DrawingCandidate {
  pageId: string;
  entryStep: number;
  drawing: DrawingPayload;
}

export interface InterpretationCandidate {
  pageId: string;
  entryStep: number;
  text: string;
}

export interface VotingCandidates {
  funniest_page: PageCandidate[];
  funniest_drawing: DrawingCandidate[];
  funniest_interpretation: InterpretationCandidate[];
  unexpected_transformation: PageCandidate[];
}

export interface VotingOpen {
  deadline: number;
  votingDurationMs: number;
  categories: VotingCandidates;
}

export interface VotingSubmitted {
  submittedCategories: VoteCategory[];
  complete: boolean;
  ballotsReceived: number;
  totalPlayers: number;
}

export interface ScoringResult {
  scoreEvents: ScoreEvent[];
  leaderboard: LeaderboardRow[];
  hostPlayerId: string;
  round: number;
  totalSteps: number;
}

// ---------------------------------------------------------------------------
// Acknowledgements
// ---------------------------------------------------------------------------

export type ErrorCode =
  | 'invalid_payload'
  | 'invalid_name'
  | 'invalid_code'
  | 'room_full'
  | 'already_started'
  | 'room_not_found'
  | 'not_in_room'
  | 'not_host'
  | 'not_enough_players'
  | 'not_all_ready'
  | 'wrong_phase'
  | 'not_your_turn'
  | 'already_submitted'
  | 'invalid_content'
  | 'vote_not_allowed'
  | 'already_voted'
  | 'session_invalid'
  | 'rate_limited'
  | 'internal_error';

export interface AppError {
  code: ErrorCode;
  message: string;
}

export type Ack<T> = { ok: true; data: T } | { ok: false; error: AppError };

/** Credentials returned once when a seat is claimed. The token is stored in the browser. */
export interface SessionGrant {
  code: string;
  playerId: string;
  sessionToken: string;
  room: RoomState;
}

export interface SubmitEntryResult {
  receipt: TurnReceipt;
}

export interface JoinRejectedPayload {
  reason: Extract<ErrorCode, 'invalid_code' | 'room_full' | 'already_started'>;
}
