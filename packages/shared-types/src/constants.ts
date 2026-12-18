/** Shared game constants. The server is authoritative; these keep client and server in sync. */

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 6;
export const ROOM_CODE_LENGTH = 6;
/** Unambiguous alphabet (no 0/O, 1/I). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const STEP_DURATION_MS = 60_000;
export const TIMEOUT_WARNING_SECONDS = 10;
export const VOTING_DURATION_MS = 120_000;
/** Rolling TTL for active rooms (lobby → scoring), refreshed on every room event. */
export const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
/** Fixed grace window that starts when scoring completes and is never refreshed. */
export const ROOM_GRACE_TTL_MS = 30 * 60 * 1000;

export const NAME_MAX_LENGTH = 20;
export const SENTENCE_MAX_LENGTH = 160;
export const INTERPRETATION_MAX_LENGTH = 160;

export const BRUSH_WIDTHS = [2, 4, 8, 14] as const;
export const INK_COLORS = ['ink', 'tomato', 'leaf', 'ochre', 'chalk'] as const;

/** Canonical vector drawing space. Points are stored in these coordinates, never screen pixels. */
export const CANVAS_WIDTH = 900;
export const CANVAS_HEIGHT = 600;

export const MAX_STROKES = 500;
export const MAX_POINTS_PER_STROKE = 2_000;
export const MAX_TOTAL_POINTS = 20_000;
export const MAX_STROKE_TIME = 30 * 60 * 1000;

export const VOTING_CATEGORIES = [
  'funniest_page',
  'funniest_drawing',
  'funniest_interpretation',
  'unexpected_transformation',
] as const;

export type VoteCategory = (typeof VOTING_CATEGORIES)[number];

/** Points and recipient rule for each award category. */
export const CATEGORY_RULES: Record<
  VoteCategory,
  { points: number; recipient: 'page_owner' | 'entry_author'; level: 'page' | 'entry' }
> = {
  funniest_page: { points: 2, recipient: 'page_owner', level: 'page' },
  funniest_drawing: { points: 1, recipient: 'entry_author', level: 'entry' },
  funniest_interpretation: { points: 1, recipient: 'entry_author', level: 'entry' },
  unexpected_transformation: { points: 1, recipient: 'page_owner', level: 'page' },
};

export const PROTOCOL_VERSION = 1;
