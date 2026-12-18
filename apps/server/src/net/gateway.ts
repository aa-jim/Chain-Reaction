import type { Server, Socket } from 'socket.io';
import type { ZodTypeAny, z } from 'zod';
import {
  createRoomSchema,
  emptyRequestSchema,
  entrySubmitSchema,
  joinRoomSchema,
  readySchema,
  reconnectSchema,
  voteSubmitSchema,
  type Ack,
  type AppError,
  type ClientToServerEvents,
  type ErrorCode,
  type InterServerEvents,
  type JoinRejectedPayload,
  type RevealPage,
  type RoomState,
  type ScoringResult,
  type ServerToClientEvents,
  type SessionGrant,
  type SocketData,
  type TurnAssignment,
  type TurnReceipt,
  type TurnTimeoutWarning,
  type VotingOpen,
  type VotingSubmitted,
} from '@exquisite-chain/shared-types';
import type { GameConfig } from '../config.js';
import { GameError } from '../game/errors.js';
import type { GameEventSink } from '../game/events.js';
import type { RoomService } from '../game/service.js';

export type GameIo = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export type GameSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

const roomChannel = (code: string) => `room:${code}`;
const playerChannel = (code: string, playerId: string) => `player:${code}:${playerId}`;
const socketKey = (code: string, playerId: string) => `${code}:${playerId}`;

class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  take(key: string, now: number): boolean {
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (entry.count >= this.limit) return false;
    entry.count += 1;
    return true;
  }

  prune(now: number): void {
    for (const [key, entry] of this.hits) {
      if (entry.resetAt <= now) this.hits.delete(key);
    }
  }

  clear(key: string): void {
    this.hits.delete(key);
  }
}

function toAppError(error: unknown): AppError {
  if (error instanceof GameError) return { code: error.code, message: error.message };
  console.error('[gateway] unexpected error', error);
  return { code: 'internal_error', message: 'Something went wrong.' };
}

function parse<T extends ZodTypeAny>(schema: T, payload: unknown): z.infer<T> {
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new GameError('invalid_payload', result.error.issues[0]?.message ?? 'Invalid payload.');
  }
  return result.data;
}

function parseJoin(payload: unknown): z.infer<typeof joinRoomSchema> {
  const result = joinRoomSchema.safeParse(payload);
  if (!result.success) {
    const field = result.error.issues[0]?.path[0];
    throw new GameError(field === 'name' ? 'invalid_name' : 'invalid_code', result.error.issues[0]?.message);
  }
  return result.data;
}

function parseCreate(payload: unknown): z.infer<typeof createRoomSchema> {
  const result = createRoomSchema.safeParse(payload);
  if (!result.success) {
    throw new GameError('invalid_name', result.error.issues[0]?.message ?? 'Enter a display name.');
  }
  return result.data;
}

function parseReconnect(payload: unknown): z.infer<typeof reconnectSchema> {
  const result = reconnectSchema.safeParse(payload);
  if (!result.success) throw new GameError('session_invalid', 'Could not resume that seat.');
  return result.data;
}

function isJoinRejection(code: ErrorCode): code is JoinRejectedPayload['reason'] {
  return code === 'invalid_code' || code === 'room_full' || code === 'already_started';
}

/** Socket.IO adapter: validation + acknowledgement envelopes only; all rules live in RoomService. */
export class SocketGateway implements GameEventSink {
  private readonly io: GameIo;
  private readonly config: GameConfig;
  private service!: RoomService;
  private readonly playerSockets = new Map<string, string>();
  private readonly eventLimiter = new RateLimiter(120, 60_000);
  private readonly authLimiter = new RateLimiter(20, 60_000);
  private readonly onDisconnect = (socket: GameSocket) => {
    this.eventLimiter.clear(socket.id);
    this.authLimiter.clear(socket.id);
    const { roomCode, playerId } = socket.data;
    if (!roomCode || !playerId) return;
    const key = socketKey(roomCode, playerId);
    if (this.playerSockets.get(key) !== socket.id) return;
    this.playerSockets.delete(key);
    void this.service.disconnect(roomCode, playerId).catch((error) => {
      console.error('[gateway] disconnect handler failed', error);
    });
  };

  constructor(io: GameIo, config: GameConfig) {
    this.io = io;
    this.config = config;
  }

  attach(service: RoomService): void {
    this.service = service;
    this.io.on('connection', (socket) => this.onConnection(socket));
  }

  private ack<T>(socket: GameSocket, ack: unknown, data: T): void {
    if (typeof ack === 'function') (ack as (result: Ack<T>) => void)({ ok: true, data });
  }

  private nack(socket: GameSocket, ack: unknown, error: AppError): void {
    if (typeof ack === 'function') (ack as (result: Ack<never>) => void)({ ok: false, error });
  }

  private allowEvent(socket: GameSocket, limiter: RateLimiter): boolean {
    return limiter.take(socket.id, Date.now());
  }

  private onConnection(socket: GameSocket): void {
    socket.on('room:create', (payload, ack) => {
      void (async () => {
        try {
          if (!this.allowEvent(socket, this.authLimiter)) throw new GameError('rate_limited', 'Too many requests. Please slow down.');
          const { hostName } = parseCreate(payload);
          const grant = await this.service.createRoom(hostName);
          this.bindSocket(socket, grant.code, grant.playerId);
          await this.service.announceState(grant.code);
          this.ack<SessionGrant>(socket, ack, grant);
        } catch (error) {
          this.nack(socket, ack, toAppError(error));
        }
      })();
    });

    socket.on('room:join', (payload, ack) => {
      void (async () => {
        let error: AppError;
        try {
          if (!this.allowEvent(socket, this.authLimiter)) throw new GameError('rate_limited', 'Too many requests. Please slow down.');
          const { code, name } = parseJoin(payload);
          const grant = await this.service.joinRoom(code, name);
          this.bindSocket(socket, grant.code, grant.playerId);
          await this.service.announceState(grant.code);
          this.ack<SessionGrant>(socket, ack, grant);
          return;
        } catch (caught) {
          error = toAppError(caught);
        }
        if (error.code === 'room_not_found') {
          error = { code: 'invalid_code', message: 'This code doesn’t look right. Check it with your host.' };
        }
        if (isJoinRejection(error.code)) {
          socket.emit('room:join_rejected', { reason: error.code });
        }
        this.nack(socket, ack, error);
      })();
    });

    socket.on('room:ready', (payload, ack) => {
      void (async () => {
        try {
          if (!this.allowEvent(socket, this.eventLimiter)) throw new GameError('rate_limited', 'Too many requests. Please slow down.');
          const { ready } = parse(readySchema, payload);
          const { roomCode, playerId } = this.requireIdentity(socket);
          const room = await this.service.setReady(roomCode, playerId, ready);
          this.ack<{ room: RoomState }>(socket, ack, { room });
        } catch (error) {
          this.nack(socket, ack, toAppError(error));
        }
      })();
    });

    socket.on('room:start', (payload, ack) => {
      void (async () => {
        try {
          if (!this.allowEvent(socket, this.eventLimiter)) throw new GameError('rate_limited', 'Too many requests. Please slow down.');
          parse(emptyRequestSchema, payload);
          const { roomCode, playerId } = this.requireIdentity(socket);
          const room = await this.service.startGame(roomCode, playerId);
          this.ack<{ room: RoomState }>(socket, ack, { room });
        } catch (error) {
          this.nack(socket, ack, toAppError(error));
        }
      })();
    });

    socket.on('room:leave', (payload, ack) => {
      void (async () => {
        try {
          if (!this.allowEvent(socket, this.eventLimiter)) throw new GameError('rate_limited', 'Too many requests. Please slow down.');
          parse(emptyRequestSchema, payload);
          const { roomCode, playerId } = this.requireIdentity(socket);
          const result = await this.service.leaveRoom(roomCode, playerId);
          this.unbindSocket(socket, roomCode, playerId);
          this.ack<{ left: true }>(socket, ack, result);
        } catch (error) {
          this.nack(socket, ack, toAppError(error));
        }
      })();
    });

    socket.on('room:restart', (payload, ack) => {
      void (async () => {
        try {
          if (!this.allowEvent(socket, this.eventLimiter)) throw new GameError('rate_limited', 'Too many requests. Please slow down.');
          parse(emptyRequestSchema, payload);
          const { roomCode, playerId } = this.requireIdentity(socket);
          const room = await this.service.restartRound(roomCode, playerId);
          this.ack<{ room: RoomState }>(socket, ack, { room });
        } catch (error) {
          this.nack(socket, ack, toAppError(error));
        }
      })();
    });

    socket.on('entry:submit', (payload, ack) => {
      void (async () => {
        try {
          if (!this.allowEvent(socket, this.eventLimiter)) throw new GameError('rate_limited', 'Too many requests. Please slow down.');
          const parsed = parse(entrySubmitSchema, payload);
          const { roomCode, playerId } = this.requireIdentity(socket);
          const result = await this.service.submitEntry(roomCode, playerId, parsed.pageId, parsed.content);
          this.ack(socket, ack, result);
        } catch (error) {
          this.nack(socket, ack, toAppError(error));
        }
      })();
    });

    socket.on('vote:submit', (payload, ack) => {
      void (async () => {
        try {
          if (!this.allowEvent(socket, this.eventLimiter)) throw new GameError('rate_limited', 'Too many requests. Please slow down.');
          const parsed = parse(voteSubmitSchema, payload);
          const { roomCode, playerId } = this.requireIdentity(socket);
          const result = await this.service.submitVote(
            roomCode,
            playerId,
            parsed.category,
            parsed.targetPageId,
            parsed.targetEntryStep,
          );
          this.ack(socket, ack, result);
        } catch (error) {
          this.nack(socket, ack, toAppError(error));
        }
      })();
    });

    socket.on('player:reconnect', (payload, ack) => {
      void (async () => {
        try {
          if (!this.allowEvent(socket, this.authLimiter)) throw new GameError('rate_limited', 'Too many requests. Please slow down.');
          const parsed = parseReconnect(payload);
          const room = await this.service.reconnect(parsed.code, parsed.playerId, parsed.sessionToken);
          this.bindSocket(socket, parsed.code, parsed.playerId);
          await this.service.announceState(parsed.code);
          await this.service.replayPlayerState(parsed.code, parsed.playerId);
          this.ack<{ room: RoomState }>(socket, ack, { room });
        } catch (error) {
          this.nack(socket, ack, toAppError(error));
        }
      })();
    });

    socket.on('disconnect', () => this.onDisconnect(socket));
  }

  private requireIdentity(socket: GameSocket): { roomCode: string; playerId: string } {
    const { roomCode, playerId } = socket.data;
    if (!roomCode || !playerId) throw new GameError('not_in_room', 'Join or create a room first.');
    return { roomCode, playerId };
  }

  /** Joins the socket to the room and private player channels, replacing any older socket for the seat. */
  private bindSocket(socket: GameSocket, code: string, playerId: string): void {
    const key = socketKey(code, playerId);
    const previous = this.playerSockets.get(key);
    if (previous && previous !== socket.id) {
      const old = this.io.sockets.sockets.get(previous);
      if (old) {
        (old as GameSocket).emit('session:replaced');
        old.leave(roomChannel(code));
        old.leave(playerChannel(code, playerId));
        old.data.roomCode = undefined;
        old.data.playerId = undefined;
        old.disconnect(true);
      }
    }
    this.playerSockets.set(key, socket.id);
    socket.data.roomCode = code;
    socket.data.playerId = playerId;
    void socket.join(roomChannel(code));
    void socket.join(playerChannel(code, playerId));
  }

  private unbindSocket(socket: GameSocket, code: string, playerId: string): void {
    const key = socketKey(code, playerId);
    if (this.playerSockets.get(key) === socket.id) this.playerSockets.delete(key);
    socket.leave(roomChannel(code));
    socket.leave(playerChannel(code, playerId));
    socket.data.roomCode = undefined;
    socket.data.playerId = undefined;
  }

  // --- GameEventSink -------------------------------------------------------

  roomState(code: string, state: RoomState): void {
    this.io.to(roomChannel(code)).emit('room:state', state);
  }

  roomClosed(code: string, reason: 'expired' | 'ended'): void {
    this.io.to(roomChannel(code)).emit('room:closed', { reason });
  }

  playerLeft(code: string, playerId: string): void {
    this.io.to(playerChannel(code, playerId)).emit('room:left');
  }

  turnAssignment(code: string, playerId: string, assignment: TurnAssignment): void {
    this.io.to(playerChannel(code, playerId)).emit('turn:assignment', assignment);
  }

  turnSubmitted(code: string, playerId: string, receipt: TurnReceipt): void {
    this.io.to(playerChannel(code, playerId)).emit('turn:submitted', receipt);
  }

  turnAutoPassed(code: string, playerId: string, receipt: TurnReceipt): void {
    this.io.to(playerChannel(code, playerId)).emit('turn:auto_passed', receipt);
  }

  timeoutWarning(code: string, warning: TurnTimeoutWarning): void {
    this.io.to(roomChannel(code)).emit('turn:timeout_warning', warning);
  }

  revealPage(code: string, page: RevealPage): void {
    this.io.to(roomChannel(code)).emit('reveal:page', page);
  }

  votingOpen(code: string, playerId: string, voting: VotingOpen): void {
    this.io.to(playerChannel(code, playerId)).emit('voting:open', voting);
  }

  votingSubmitted(code: string, playerId: string, status: VotingSubmitted): void {
    this.io.to(playerChannel(code, playerId)).emit('voting:submitted', status);
  }

  scoringResult(code: string, result: ScoringResult): void {
    this.io.to(roomChannel(code)).emit('scoring:result', result);
  }

  getConfig(): GameConfig {
    return this.config;
  }
}
