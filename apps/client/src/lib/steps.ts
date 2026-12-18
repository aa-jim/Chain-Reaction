import type { EntryType } from '@exquisite-chain/shared-types';
import { strings } from '../content/strings';

/** Step 0 is the opening sentence; odd steps draw; even steps after 0 interpret. */
export function stepTypeFor(step: number): EntryType {
  if (step === 0) return 'sentence';
  return step % 2 === 1 ? 'drawing' : 'interpretation';
}

export function stepTypesFor(totalSteps: number): EntryType[] {
  return Array.from({ length: totalSteps }, (_, step) => stepTypeFor(step));
}

export function endsOnGuess(totalSteps: number): boolean {
  return totalSteps % 2 === 1;
}

export function stepLabel(type: EntryType): string {
  return strings.turn.stepLabels[type];
}

export function totalStepsFromPlayers(count: number, fallback: number): number {
  return count > 0 ? count : fallback;
}
