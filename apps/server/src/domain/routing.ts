import type { DrawingPayload, EntryType, Page } from '@exquisite-chain/shared-types';

/** Step 0 is always the opening sentence; afterwards odd steps draw and even steps interpret. */
export function stepTypeForStep(stepIndex: number): EntryType {
  if (stepIndex === 0) return 'sentence';
  return stepIndex % 2 === 1 ? 'drawing' : 'interpretation';
}

/** Holder of a page at global step k: (ownerSeat + k) mod N. */
export function holderSeatForPage(ownerSeat: number, stepIndex: number, totalSteps: number): number {
  return (((ownerSeat + stepIndex) % totalSteps) + totalSteps) % totalSteps;
}

/** Owner of the page a seat holds at global step k. */
export function ownerSeatForHolder(holderSeat: number, stepIndex: number, totalSteps: number): number {
  return (((holderSeat - stepIndex) % totalSteps) + totalSteps) % totalSteps;
}

export function pageForHolder(
  pages: Page[],
  holderSeat: number,
  stepIndex: number,
  totalSteps: number,
): Page | undefined {
  const ownerSeat = ownerSeatForHolder(holderSeat, stepIndex, totalSteps);
  return pages.find((page) => page.ownerSeat === ownerSeat);
}

/** The last step ends on a drawing for even N and on a guess for odd N — intentional. */
export function endsOnGuess(totalSteps: number): boolean {
  return stepTypeForStep(totalSteps - 1) === 'interpretation';
}

export function stepTypeCounts(totalSteps: number): { sentences: number; drawings: number; interpretations: number } {
  let drawings = 0;
  let interpretations = 0;
  for (let step = 1; step < totalSteps; step += 1) {
    if (step % 2 === 1) drawings += 1;
    else interpretations += 1;
  }
  return { sentences: 1, drawings, interpretations };
}

export function blankContentForStep(stepType: EntryType): string | DrawingPayload {
  return stepType === 'drawing' ? { strokes: [] } : '';
}

export function hasEntryAtStep(page: Page, stepIndex: number): boolean {
  return page.entries.some((entry) => entry.step === stepIndex);
}

export function countSubmittedAtStep(pages: Page[], stepIndex: number): number {
  return pages.reduce((count, page) => count + (hasEntryAtStep(page, stepIndex) ? 1 : 0), 0);
}
