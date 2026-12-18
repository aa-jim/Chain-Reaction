import { z } from 'zod';
import {
  BRUSH_WIDTHS,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  INK_COLORS,
  INTERPRETATION_MAX_LENGTH,
  MAX_POINTS_PER_STROKE,
  MAX_STROKES,
  MAX_STROKE_TIME,
  MAX_TOTAL_POINTS,
  NAME_MAX_LENGTH,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  SENTENCE_MAX_LENGTH,
  VOTING_CATEGORIES,
} from './constants.js';

const roomCodeSchema = z
  .string()
  .transform((value) => value.trim().toUpperCase())
  .pipe(
    z
      .string()
      .length(ROOM_CODE_LENGTH, 'Room codes are six characters.')
      .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]+$`), 'This code doesn’t look right.'),
  );

export const displayNameSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(1, 'Enter a display name.')
      .max(NAME_MAX_LENGTH, `Keep your name to ${NAME_MAX_LENGTH} characters.`)
      .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), 'Name contains invalid characters.'),
  );

const strokePointSchema = z
  .object({
    x: z.number().finite().min(0).max(CANVAS_WIDTH),
    y: z.number().finite().min(0).max(CANVAS_HEIGHT),
    t: z.number().finite().min(0).max(MAX_STROKE_TIME),
  })
  .strict();

const strokeSchema = z
  .object({
    color: z.enum(INK_COLORS),
    width: z.union([z.literal(2), z.literal(4), z.literal(8), z.literal(14)]),
    points: z.array(strokePointSchema).min(1).max(MAX_POINTS_PER_STROKE),
  })
  .strict();

export const drawingPayloadSchema = z
  .object({
    strokes: z.array(strokeSchema).max(MAX_STROKES),
  })
  .strict()
  .superRefine((payload, ctx) => {
    const total = payload.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0);
    if (total > MAX_TOTAL_POINTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Drawing has too many points (max ${MAX_TOTAL_POINTS}).`,
      });
    }
  });

export const entryContentSchema = z.union([
  z.string().max(SENTENCE_MAX_LENGTH),
  drawingPayloadSchema,
]);

export const createRoomSchema = z
  .object({
    hostName: displayNameSchema,
  })
  .strict();

export const joinRoomSchema = z
  .object({
    code: roomCodeSchema,
    name: displayNameSchema,
  })
  .strict();

export const emptyRequestSchema = z.object({}).strict();

export const readySchema = z
  .object({
    ready: z.boolean(),
  })
  .strict();

export const entrySubmitSchema = z
  .object({
    pageId: z.string().min(1).max(80),
    content: entryContentSchema,
  })
  .strict();

export const voteSubmitSchema = z
  .object({
    category: z.enum(VOTING_CATEGORIES),
    targetPageId: z.string().min(1).max(80),
    targetEntryStep: z.number().int().min(0).max(5).optional(),
  })
  .strict();

export const reconnectSchema = z
  .object({
    code: roomCodeSchema,
    playerId: z.string().min(1).max(80),
    sessionToken: z.string().min(16).max(200),
  })
  .strict();

export type CreateRoomRequest = z.infer<typeof createRoomSchema>;
export type JoinRoomRequest = z.infer<typeof joinRoomSchema>;
export type EmptyRequest = z.infer<typeof emptyRequestSchema>;
export type ReadyRequest = z.infer<typeof readySchema>;
export type EntrySubmitRequest = z.infer<typeof entrySubmitSchema>;
export type VoteSubmitRequest = z.infer<typeof voteSubmitSchema>;
export type ReconnectRequest = z.infer<typeof reconnectSchema>;

/** Text limits depend on the step being answered. */
export function textLimitForStep(stepType: 'sentence' | 'drawing' | 'interpretation'): number {
  return stepType === 'sentence' ? SENTENCE_MAX_LENGTH : INTERPRETATION_MAX_LENGTH;
}

/** Shared helper so the server can reject empty manual submissions. */
export function isEmptyContent(content: unknown): boolean {
  if (typeof content === 'string') return content.trim().length === 0;
  if (content && typeof content === 'object' && 'strokes' in content) {
    const strokes = (content as { strokes?: unknown[] }).strokes;
    return !Array.isArray(strokes) || strokes.length === 0;
  }
  return true;
}

export { roomCodeSchema };
