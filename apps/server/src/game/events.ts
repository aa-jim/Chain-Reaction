import type {
  RevealPage,
  RoomState,
  ScoringResult,
  TurnAssignment,
  TurnReceipt,
  TurnTimeoutWarning,
  VotingOpen,
  VotingSubmitted,
} from '@exquisite-chain/shared-types';

/** Outbound side effects of the game service. The gateway maps these onto Socket.IO rooms. */
export interface GameEventSink {
  roomState(code: string, state: RoomState): void;
  roomClosed(code: string, reason: 'expired' | 'ended'): void;
  playerLeft(code: string, playerId: string): void;
  turnAssignment(code: string, playerId: string, assignment: TurnAssignment): void;
  turnSubmitted(code: string, playerId: string, receipt: TurnReceipt): void;
  turnAutoPassed(code: string, playerId: string, receipt: TurnReceipt): void;
  timeoutWarning(code: string, warning: TurnTimeoutWarning): void;
  revealPage(code: string, page: RevealPage): void;
  votingOpen(code: string, playerId: string, voting: VotingOpen): void;
  votingSubmitted(code: string, playerId: string, status: VotingSubmitted): void;
  scoringResult(code: string, result: ScoringResult): void;
}

/** No-op sink for pure tests that only inspect returned values. */
export class NullEventSink implements GameEventSink {
  roomState(): void {}
  roomClosed(): void {}
  playerLeft(): void {}
  turnAssignment(): void {}
  turnSubmitted(): void {}
  turnAutoPassed(): void {}
  timeoutWarning(): void {}
  revealPage(): void {}
  votingOpen(): void {}
  votingSubmitted(): void {}
  scoringResult(): void {}
}
