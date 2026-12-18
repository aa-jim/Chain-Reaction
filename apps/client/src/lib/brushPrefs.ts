import type { BrushWidth, InkColor } from '@exquisite-chain/shared-types';

/**
 * In-memory brush preference for this page session (spec §7: persists across the player's own turns).
 * Not written to localStorage: only room session credentials are persisted client-side.
 */
interface BrushPrefs {
  width: BrushWidth;
  color: InkColor;
}

let prefs: BrushPrefs = { width: 8, color: 'leaf' };

export function getBrushPrefs(): BrushPrefs {
  return prefs;
}

export function setBrushWidth(width: BrushWidth): void {
  prefs = { ...prefs, width };
}

export function setBrushColor(color: InkColor): void {
  prefs = { ...prefs, color };
}
