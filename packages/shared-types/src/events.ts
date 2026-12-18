import type {
  Ack,
  JoinRejectedPayload,
  RevealPage,
  RoomState,
  ScoringResult,
  SessionGrant,
  SubmitEntryResult,
  TurnAssignment,
  TurnReceipt,
  TurnTimeoutWarning,
  VotingOpen,
  VotingSubmitted,
} from './model.js';
import type {
  CreateRoomRequest,
  EmptyRequest,
  EntrySubmitRequest,
  JoinRoomRequest,
  ReadyRequest,
  ReconnectRequest,
  VoteSubmitRequest,
} from './schemas.js';

export interface RoomCommandResult {
  room: RoomState;
}

/**
 * Client → server contract.
 * Every command carries an acknowledgement so the UI can show deterministic errors.
 */
export interface ClientToServerEvents {
  'room:create': (payload: CreateRoomRequest, ack: (result: Ack<SessionGrant>) => void) => void;
  'room:join': (payload: JoinRoomRequest, ack: (result: Ack<SessionGrant>) => void) => void;
  'room:ready': (payload: ReadyRequest, ack: (result: Ack<RoomCommandResult>) => void) => void;
  'room:start': (payload: EmptyRequest, ack: (result: Ack<RoomCommandResult>) => void) => void;
  'room:leave': (payload: EmptyRequest, ack: (result: Ack<{ left: true }>) => void) => void;
  'room:restart': (payload: EmptyRequest, ack: (result: Ack<RoomCommandResult>) => void) => void;
  'entry:submit': (payload: EntrySubmitRequest, ack: (result: Ack<SubmitEntryResult>) => void) => void;
  'vote:submit': (payload: VoteSubmitRequest, ack: (result: Ack<{ voting: VotingSubmitted }>) => void) => void;
  'player:reconnect': (payload: ReconnectRequest, ack: (result: Ack<RoomCommandResult>) => void) => void;
}

/**
 * Server → client contract.
 * `room:state` and the phase events never contain folded history, ballots or token hashes.
 */
export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void;
  'room:join_rejected': (payload: JoinRejectedPayload) => void;
  'room:left': () => void;
  'room:closed': (payload: { reason: 'expired' | 'ended' }) => void;
  'turn:assignment': (assignment: TurnAssignment) => void;
  /** Manual submission receipt; also replayed on reconnect while waiting for the next step. */
  'turn:submitted': (receipt: TurnReceipt) => void;
  /** Timeout receipt; replayed on reconnect for a player whose current-step entry was auto-passed. */
  'turn:auto_passed': (receipt: TurnReceipt) => void;
  'turn:timeout_warning': (warning: TurnTimeoutWarning) => void;
  'reveal:page': (page: RevealPage) => void;
  'voting:open': (voting: VotingOpen) => void;
  'voting:submitted': (status: VotingSubmitted) => void;
  'scoring:result': (result: ScoringResult) => void;
  'session:replaced': () => void;
}

export interface InterServerEvents {
  // Single authoritative process per shard for MVP; reserved for scaling.
}

export interface SocketData {
  playerId?: string;
  roomCode?: string;
}
