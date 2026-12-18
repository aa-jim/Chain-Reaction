import type {
  Ballot,
  Page,
  Player,
  RoomPhase,
} from '@exquisite-chain/shared-types';

/** Authoritative room — lives only on the server / in the room store. */
export interface AuthoritativeRoom {
  code: string;
  phase: RoomPhase;
  players: Player[];
  pages: Page[];
  stepIndex: number;
  totalSteps: number;
  hostPlayerId: string;
  round: number;
  deadline: number | null;
  /**
   * Set when scoring completes. From then on the room expires at this fixed instant;
   * later saves keep the remaining time instead of extending it. Cleared by Play again.
   */
  graceExpiresAt: number | null;
  ballots: Ballot[];
  createdAt: number;
  updatedAt: number;
}
