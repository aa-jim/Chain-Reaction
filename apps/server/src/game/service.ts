import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  CATEGORY_RULES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  INTERPRETATION_MAX_LENGTH,
  SENTENCE_MAX_LENGTH,
  VOTING_CATEGORIES,
  type Entry,
  type EntryContent,
  type EntryType,
  type RoomState,
  type ScoreEvent,
  type SubmitEntryResult,
  type TurnReceipt,
  type VoteCategory,
  type VotingSubmitted,
} from '@exquisite-chain/shared-types';
import type { GameConfig } from '../config.js';
import {
  countSubmittedAtStep,
  blankContentForStep,
  hasEntryAtStep,
  holderSeatForPage,
  pageForHolder,
  stepTypeForStep,
} from '../domain/routing.js';
import { buildLeaderboard, tallyBallots } from '../domain/scoring.js';
import {
  toRevealPages,
  toRoomState,
  toScoringResult,
  toTurnAssignmentForSeat,
  toTurnReceiptForSeat,
  toVotingOpen,
} from '../domain/projections.js';
import {
  allEligibleVotersComplete,
  autoPassBallotsForSeat,
  countCompletedBallots,
  isEligibleBallotTarget,
  votingParticipantSeats,
  votingStatusForSeat,
} from '../domain/voting.js';
import { KeyedLock } from '../store/locks.js';
import type { RoomStore } from '../store/types.js';
import { GameError } from './errors.js';
import type { GameEventSink } from './events.js';
import type { AuthoritativeRoom } from './types.js';

interface TimerEntry {
  key: string;
  expiry: NodeJS.Timeout;
  warning?: NodeJS.Timeout;
}

export interface SessionGrantInternal {
  code: string;
  playerId: string;
  sessionToken: string;
  room: RoomState;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function tokenMatches(token: string, expectedHash: string): boolean {
  try {
    const actual = Buffer.from(hashToken(token), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

function timerKey(room: AuthoritativeRoom): string {
  if (room.deadline === null) return 'none';
  return `${room.phase}:${room.round}:${room.stepIndex}:${room.deadline}`;
}

/**
 * Authoritative game service. All state transitions run under a per-room lock.
 * Pure rules live in domain/; this class owns lifecycle, persistence and timers.
 */
export class RoomService {
  private readonly store: RoomStore;
  private readonly events: GameEventSink;
  private readonly config: GameConfig;
  private readonly clock: () => number;
  private readonly lock = new KeyedLock();
  private readonly timers = new Map<string, TimerEntry>();
  private stopped = true;

  constructor(
    store: RoomStore,
    events: GameEventSink,
    config: GameConfig,
    clock: () => number = Date.now,
  ) {
    this.store = store;
    this.events = events;
    this.config = config;
    this.clock = clock;
  }

  // -------------------------------------------------------------------------
  // Scheduler
  // -------------------------------------------------------------------------

  async startScheduler(): Promise<void> {
    this.stopped = false;
    const codes = await this.store.listCodes();
    for (const code of codes) {
      const room = await this.store.get(code);
      if (room) this.schedule(room);
    }
  }

  stop(): void {
    this.stopped = true;
    for (const code of [...this.timers.keys()]) this.clearTimer(code);
  }

  private clearTimer(code: string): void {
    const entry = this.timers.get(code);
    if (!entry) return;
    clearTimeout(entry.expiry);
    if (entry.warning) clearTimeout(entry.warning);
    this.timers.delete(code);
  }

  private schedule(room: AuthoritativeRoom): void {
    if (this.stopped) return;
    const key = timerKey(room);
    const existing = this.timers.get(room.code);
    if (existing && existing.key === key) return;
    this.clearTimer(room.code);
    if (room.deadline === null) return;

    const now = this.clock();
    const expiryDelay = Math.max(0, room.deadline - now);
    const expiry = setTimeout(() => {
      void this.onExpiry(room.code, key);
    }, expiryDelay);
    let warning: NodeJS.Timeout | undefined;

    const stepPhase = room.phase === 'writing' || room.phase === 'chain';
    if (stepPhase && this.config.warningSeconds > 0) {
      const warningAt = room.deadline - this.config.warningSeconds * 1000;
      if (warningAt > now) {
        warning = setTimeout(() => {
          void this.onWarning(room.code, key);
        }, warningAt - now);
      }
    }

    this.timers.set(room.code, { key, expiry, ...(warning ? { warning } : {}) });
  }

  private async onWarning(code: string, key: string): Promise<void> {
    if (this.stopped) return;
    try {
      await this.lock.run(code, async () => {
        const room = await this.store.get(code);
        if (!room || timerKey(room) !== key || room.deadline === null) return;
        if (room.phase !== 'writing' && room.phase !== 'chain') return;
        this.events.timeoutWarning(code, {
          secondsLeft: Math.max(0, Math.ceil((room.deadline - this.clock()) / 1000)),
          deadline: room.deadline,
        });
      });
    } catch (error) {
      console.error('[timer] warning handler failed', error);
    }
  }

  private async onExpiry(code: string, key: string): Promise<void> {
    if (this.stopped) return;
    try {
      await this.lock.run(code, async () => {
        const room = await this.store.get(code);
        if (!room || timerKey(room) !== key || room.deadline === null) return;
        const now = this.clock();
        if (now < room.deadline) {
          // The clock can fire a few milliseconds early; replace the spent timer.
          this.clearTimer(code);
          this.schedule(room);
          return;
        }
        if (room.phase === 'writing' || room.phase === 'chain') {
          await this.handleStepTimeoutLocked(room, now);
        } else if (room.phase === 'voting') {
          await this.finalizeVotingLocked(room, now);
        }
      });
    } catch (error) {
      console.error('[timer] expiry handler failed', error);
      const entry = this.timers.get(code);
      if (entry) {
        const retry = setTimeout(() => void this.onExpiry(code, key), 500);
        entry.expiry = retry;
      }
    }
  }

  /**
   * Active rooms get the rolling TTL, refreshed on every save. Once scoring has completed
   * the room gets a fixed grace window: later saves only ever shorten the remaining time.
   */
  private ttlFor(room: AuthoritativeRoom): number {
    if (room.phase === 'scoring' && room.graceExpiresAt !== null) {
      return Math.max(1, room.graceExpiresAt - this.clock());
    }
    return this.config.roomTtlMs;
  }

  private async persistAndBroadcast(room: AuthoritativeRoom): Promise<void> {
    room.updatedAt = this.clock();
    await this.store.save(room, this.ttlFor(room));
    this.schedule(room);
    this.events.roomState(room.code, toRoomState(room));
  }

  // -------------------------------------------------------------------------
  // Room lifecycle
  // -------------------------------------------------------------------------

  async createRoom(hostName: string): Promise<SessionGrantInternal> {
    const now = this.clock();
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const code = this.generateCode();
      const sessionToken = randomToken();
      const playerId = randomUUID();
      const room: AuthoritativeRoom = {
        code,
        phase: 'lobby',
        players: [
          {
            id: playerId,
            name: hostName,
            seat: 0,
            connected: true,
            ready: false,
            score: 0,
            left: false,
            sessionTokenHash: hashToken(sessionToken),
          },
        ],
        pages: [],
        stepIndex: 0,
        totalSteps: 0,
        hostPlayerId: playerId,
        round: 0,
        deadline: null,
        graceExpiresAt: null,
        ballots: [],
        createdAt: now,
        updatedAt: now,
      };
      if (await this.store.create(room, this.config.roomTtlMs)) {
        return { code, playerId, sessionToken, room: toRoomState(room) };
      }
    }
    throw new GameError('internal_error', 'Could not allocate a room code.');
  }

  private generateCode(): string {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
      code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
    }
    return code;
  }

  async joinRoom(code: string, name: string): Promise<SessionGrantInternal> {
    return this.lock.run(code, async () => {
      const room = await this.requireRoom(code);
      if (room.phase !== 'lobby') throw new GameError('already_started', 'This room has already started.');
      if (room.players.length >= MAX_PLAYERS) throw new GameError('room_full', 'This room is full.');

      const usedSeats = new Set(room.players.map((player) => player.seat));
      let seat = 0;
      while (usedSeats.has(seat)) seat += 1;

      const sessionToken = randomToken();
      const playerId = randomUUID();
      room.players.push({
        id: playerId,
        name,
        seat,
        connected: true,
        ready: false,
        score: 0,
        left: false,
        sessionTokenHash: hashToken(sessionToken),
      });
      room.updatedAt = this.clock();
      await this.store.save(room, this.ttlFor(room));
      return { code, playerId, sessionToken, room: toRoomState(room) };
    });
  }

  /** Loads the room and emits its current public state to everyone in the room channel. */
  async announceState(code: string): Promise<void> {
    const room = await this.store.get(code);
    if (room) this.events.roomState(code, toRoomState(room));
  }

  async setReady(code: string, playerId: string, ready: boolean): Promise<RoomState> {
    return this.lock.run(code, async () => {
      const room = await this.requireRoom(code);
      if (room.phase !== 'lobby') throw new GameError('wrong_phase', 'The game has already started.');
      const player = this.requirePlayer(room, playerId);
      player.ready = ready;
      await this.persistAndBroadcast(room);
      return toRoomState(room);
    });
  }

  async startGame(code: string, playerId: string): Promise<RoomState> {
    return this.lock.run(code, async () => {
      const room = await this.requireRoom(code);
      const host = this.requirePlayer(room, playerId);
      if (room.hostPlayerId !== host.id) throw new GameError('not_host', 'Only the host can start.');
      if (room.phase !== 'lobby') throw new GameError('wrong_phase', 'The game has already started.');
      if (room.players.length < MIN_PLAYERS) {
        throw new GameError('not_enough_players', `At least ${MIN_PLAYERS} players are needed.`);
      }
      if (room.players.some((player) => player.left || !player.connected || !player.ready)) {
        throw new GameError('not_all_ready', 'Every player must be connected and ready.');
      }

      const now = this.clock();
      const seats = room.players.map((player) => player.seat).sort((a, b) => a - b);
      room.round += 1;
      room.players = room.players
        .filter((player) => !player.left)
        .sort((a, b) => a.seat - b.seat);
      room.pages = seats.map((seat) => ({
        id: randomUUID(),
        ownerSeat: seat,
        entries: [],
      }));
      room.totalSteps = room.pages.length;
      room.stepIndex = 0;
      room.phase = 'writing';
      room.deadline = now + this.config.stepDurationMs;
      room.ballots = [];
      for (const player of room.players) player.score = 0;

      await this.store.save(room, this.ttlFor(room));
      this.schedule(room);
      this.events.roomState(code, toRoomState(room));
      this.sendAssignments(room);
      return toRoomState(room);
    });
  }

  // -------------------------------------------------------------------------
  // Turns
  // -------------------------------------------------------------------------

  async submitEntry(
    code: string,
    playerId: string,
    pageId: string,
    content: unknown,
  ): Promise<SubmitEntryResult> {
    return this.lock.run(code, async () => {
      const room = await this.requireRoom(code);
      const player = this.requirePlayer(room, playerId);
      if (room.phase !== 'writing' && room.phase !== 'chain') {
        throw new GameError('wrong_phase', 'There is no active turn.');
      }
      const now = this.clock();
      if (room.deadline !== null && now >= room.deadline) {
        await this.handleStepTimeoutLocked(room, now);
        throw new GameError('wrong_phase', 'The turn already ended.');
      }

      const stepType = stepTypeForStep(room.stepIndex);
      const page = pageForHolder(room.pages, player.seat, room.stepIndex, room.totalSteps);
      if (!page || page.id !== pageId) throw new GameError('not_your_turn', 'You do not hold that page.');
      if (hasEntryAtStep(page, room.stepIndex)) {
        throw new GameError('already_submitted', 'You already submitted for this turn.');
      }

      const normalized = this.normalizeContent(stepType, content);
      const entry: Entry = {
        step: room.stepIndex,
        type: stepType,
        authorSeat: player.seat,
        content: normalized,
        submittedAt: now,
        autoPassed: false,
      };
      page.entries.push(entry);

      const receipt = toTurnReceiptForSeat(room, player.seat, false);
      if (!receipt) throw new GameError('internal_error', 'Could not build receipt.');
      this.events.turnSubmitted(code, player.id, receipt);

      if (countSubmittedAtStep(room.pages, room.stepIndex) >= room.totalSteps) {
        await this.advanceAfterStepCompleteLocked(room, now);
      } else {
        await this.persistAndBroadcast(room);
      }
      return { receipt };
    });
  }

  private normalizeContent(stepType: EntryType, content: unknown): EntryContent {
    if (stepType === 'drawing') {
      if (
        !content ||
        typeof content !== 'object' ||
        !('strokes' in content) ||
        !Array.isArray((content as { strokes?: unknown }).strokes) ||
        (content as { strokes: unknown[] }).strokes.length === 0
      ) {
        throw new GameError('invalid_content', 'A drawing needs at least one stroke.');
      }
      return structuredClone(content) as EntryContent;
    }

    if (typeof content !== 'string') throw new GameError('invalid_content', 'Text is required.');
    const text = content.trim();
    const limit = stepType === 'sentence' ? SENTENCE_MAX_LENGTH : INTERPRETATION_MAX_LENGTH;
    if (text.length === 0) throw new GameError('invalid_content', 'Write something first.');
    if (text.length > limit) throw new GameError('invalid_content', `Keep it to ${limit} characters.`);
    return text;
  }

  private async handleStepTimeoutLocked(room: AuthoritativeRoom, now: number): Promise<void> {
    const step = room.stepIndex;
    const stepType = stepTypeForStep(step);
    const receipts: { playerId: string; receipt: TurnReceipt }[] = [];

    for (const page of room.pages) {
      if (hasEntryAtStep(page, step)) continue;
      const holderSeat = holderSeatForPage(page.ownerSeat, step, room.totalSteps);
      page.entries.push({
        step,
        type: stepType,
        authorSeat: holderSeat,
        content: blankContentForStep(stepType),
        submittedAt: now,
        autoPassed: true,
      });
      const holder = room.players.find((candidate) => candidate.seat === holderSeat);
      if (holder && !holder.left) {
        receipts.push({
          playerId: holder.id,
          receipt: {
            pageId: page.id,
            stepIndex: step,
            stepType,
            autoPassed: true,
            submittedCount: room.totalSteps,
            totalPlayers: room.totalSteps,
          },
        });
      }
    }

    for (const item of receipts) {
      this.events.turnAutoPassed(room.code, item.playerId, item.receipt);
    }
    await this.advanceAfterStepCompleteLocked(room, now);
  }

  private async advanceAfterStepCompleteLocked(room: AuthoritativeRoom, now: number): Promise<void> {
    let guard = room.totalSteps + 2;
    while (guard > 0) {
      guard -= 1;
      if (room.stepIndex + 1 >= room.totalSteps) {
        await this.startVotingLocked(room, now);
        return;
      }
      room.stepIndex += 1;
      room.phase = 'chain';
      room.deadline = now + this.config.stepDurationMs;
      this.fillLeftGhostsForCurrentStep(room, now);
      if (countSubmittedAtStep(room.pages, room.stepIndex) < room.totalSteps) break;
    }
    await this.persistAndBroadcast(room);
    this.sendAssignments(room);
  }

  /** Seats belonging to players who voluntarily left are filled immediately so nobody waits on them. */
  private fillLeftGhostsForCurrentStep(room: AuthoritativeRoom, now: number): void {
    const step = room.stepIndex;
    const stepType = stepTypeForStep(step);
    for (const page of room.pages) {
      if (hasEntryAtStep(page, step)) continue;
      const holderSeat = holderSeatForPage(page.ownerSeat, step, room.totalSteps);
      const holder = room.players.find((player) => player.seat === holderSeat);
      if (!holder?.left) continue;
      page.entries.push({
        step,
        type: stepType,
        authorSeat: holderSeat,
        content: blankContentForStep(stepType),
        submittedAt: now,
        autoPassed: true,
      });
    }
  }

  private sendAssignments(room: AuthoritativeRoom): void {
    for (const player of room.players) {
      if (player.left) continue;
      const assignment = toTurnAssignmentForSeat(room, player.seat);
      if (assignment) this.events.turnAssignment(room.code, player.id, assignment);
    }
  }

  // -------------------------------------------------------------------------
  // Voting & scoring
  // -------------------------------------------------------------------------

  /**
   * Auto-passes every unsubmitted category for a seat (disconnect / leave).
   * Pushes real ballots so scoring can attribute points, then finalizes if
   * every participant is now complete.
   */
  private async autoPassVotesForSeatLocked(
    room: AuthoritativeRoom,
    seat: number,
    now: number,
  ): Promise<void> {
    const ballots = autoPassBallotsForSeat(room, seat);
    for (const ballot of ballots) {
      room.ballots.push(ballot);
    }
    const player = room.players.find((p) => p.seat === seat);
    if (player && ballots.length > 0) {
      this.events.votingSubmitted(room.code, player.id, votingStatusForSeat(room, seat));
    }
    if (allEligibleVotersComplete(room)) {
      await this.finalizeVotingLocked(room, now);
    } else {
      await this.persistAndBroadcast(room);
    }
  }

  private async startVotingLocked(room: AuthoritativeRoom, now: number): Promise<void> {
    room.phase = 'voting';
    room.deadline = now + this.config.votingDurationMs;
    room.ballots = [];
    room.updatedAt = now;
    await this.store.save(room, this.ttlFor(room));
    this.schedule(room);

    this.events.roomState(room.code, toRoomState(room));
    for (const page of toRevealPages(room)) {
      this.events.revealPage(room.code, page);
    }

    // Auto-pass votes for players already disconnected or left when voting opens.
    for (const player of room.players) {
      if (player.connected && !player.left) continue;
      const ballots = autoPassBallotsForSeat(room, player.seat);
      for (const ballot of ballots) {
        room.ballots.push(ballot);
      }
    }

    for (const player of room.players) {
      if (player.left) continue;
      this.events.votingOpen(
        room.code,
        player.id,
        toVotingOpen(room, player.seat, this.config.votingDurationMs),
      );
      this.events.votingSubmitted(room.code, player.id, votingStatusForSeat(room, player.seat));
    }

    if (allEligibleVotersComplete(room)) {
      await this.finalizeVotingLocked(room, now);
    }
  }

  async submitVote(
    code: string,
    playerId: string,
    category: VoteCategory,
    targetPageId: string,
    targetEntryStep?: number,
  ): Promise<{ voting: VotingSubmitted }> {
    return this.lock.run(code, async () => {
      const room = await this.requireRoom(code);
      const player = this.requirePlayer(room, playerId);
      if (room.phase !== 'voting') throw new GameError('wrong_phase', 'Voting is not open.');
      const now = this.clock();
      if (room.deadline !== null && now >= room.deadline) {
        await this.finalizeVotingLocked(room, now);
        throw new GameError('wrong_phase', 'Voting has closed.');
      }
      if (!VOTING_CATEGORIES.includes(category)) {
        throw new GameError('invalid_payload', 'Unknown category.');
      }
      if (
        room.ballots.some(
          (ballot) => ballot.voterSeat === player.seat && ballot.category === category,
        )
      ) {
        throw new GameError('already_voted', 'You already locked this category.');
      }
      if (
        !isEligibleBallotTarget(room, player.seat, category, targetPageId, targetEntryStep)
      ) {
        throw new GameError('vote_not_allowed', 'That candidate is not eligible for you.');
      }

      room.ballots.push({
        voterSeat: player.seat,
        category,
        targetPageId,
        ...(targetEntryStep !== undefined ? { targetEntryStep } : {}),
      });
      const status = votingStatusForSeat(room, player.seat);
      this.events.votingSubmitted(code, player.id, status);

      if (allEligibleVotersComplete(room)) {
        await this.finalizeVotingLocked(room, now);
      } else {
        await this.persistAndBroadcast(room);
      }
      return { voting: status };
    });
  }

  private async finalizeVotingLocked(room: AuthoritativeRoom, now: number): Promise<void> {
    const scoreEvents = tallyBallots(room);
    const leaderboard = buildLeaderboard(room.players, scoreEvents);
    for (const player of room.players) {
      player.score = scoreEvents
        .filter((event) => event.playerSeat === player.seat)
        .reduce((sum, event) => sum + event.points, 0);
    }
    room.phase = 'scoring';
    room.deadline = null;
    // Scoring is final: replace the rolling TTL with a fixed grace window.
    room.graceExpiresAt = now + this.config.roomGraceTtlMs;
    room.updatedAt = now;
    await this.store.save(room, this.ttlFor(room));
    this.schedule(room);
    this.events.scoringResult(room.code, toScoringResult(room, scoreEvents, leaderboard));
    this.events.roomState(room.code, toRoomState(room));
  }

  // -------------------------------------------------------------------------
  // Disconnect / reconnect / leaving
  // -------------------------------------------------------------------------

  async disconnect(code: string, playerId: string): Promise<void> {
    await this.lock.run(code, async () => {
      const room = await this.store.get(code);
      if (!room) return;
      const player = room.players.find((candidate) => candidate.id === playerId);
      if (!player || player.left || !player.connected) return;
      player.connected = false;
      this.ensureHost(room);
      const now = this.clock();
      if (room.phase === 'voting') {
        await this.autoPassVotesForSeatLocked(room, player.seat, now);
      } else {
        await this.persistAndBroadcast(room);
      }
    });
  }

  async reconnect(code: string, playerId: string, sessionToken: string): Promise<RoomState> {
    return this.lock.run(code, async () => {
      const room = await this.store.get(code);
      const player = room?.players.find((candidate) => candidate.id === playerId);
      if (!room || !player || player.left || !tokenMatches(sessionToken, player.sessionTokenHash)) {
        throw new GameError('session_invalid', 'Could not resume that seat.');
      }
      player.connected = true;
      this.ensureHost(room);
      await this.persistAndBroadcast(room);
      return toRoomState(room);
    });
  }

  /** Replays the private events this player needs to rebuild their current screen after reconnect. */
  async replayPlayerState(code: string, playerId: string): Promise<void> {
    await this.lock.run(code, async () => {
      const room = await this.store.get(code);
      if (!room) return;
      const player = room.players.find((candidate) => candidate.id === playerId);
      if (!player || player.left) return;

      if (room.phase === 'writing' || room.phase === 'chain') {
        const page = pageForHolder(room.pages, player.seat, room.stepIndex, room.totalSteps);
        if (!page) return;
        const entry = page.entries.find((candidate) => candidate.step === room.stepIndex);
        if (entry) {
          const receipt = toTurnReceiptForSeat(room, player.seat, entry.autoPassed);
          if (receipt) {
            if (entry.autoPassed) this.events.turnAutoPassed(code, playerId, receipt);
            else this.events.turnSubmitted(code, playerId, receipt);
          }
        } else {
          const assignment = toTurnAssignmentForSeat(room, player.seat);
          if (assignment) this.events.turnAssignment(code, playerId, assignment);
        }
        return;
      }

      if (room.phase === 'voting') {
        for (const page of toRevealPages(room)) this.events.revealPage(code, page);
        this.events.votingOpen(
          code,
          playerId,
          toVotingOpen(room, player.seat, this.config.votingDurationMs),
        );
        this.events.votingSubmitted(code, playerId, votingStatusForSeat(room, player.seat));
        return;
      }

      if (room.phase === 'scoring') {
        const scoreEvents = tallyBallots(room);
        const leaderboard = buildLeaderboard(room.players, scoreEvents);
        this.events.scoringResult(code, toScoringResult(room, scoreEvents, leaderboard));
      }
    });
  }

  async leaveRoom(code: string, playerId: string): Promise<{ left: true }> {
    return this.lock.run(code, async () => {
      const room = await this.requireRoom(code);
      const player = room.players.find((candidate) => candidate.id === playerId && !candidate.left);
      if (!player) throw new GameError('not_in_room', 'You are not in that room.');

      if (room.phase === 'lobby') {
        room.players = room.players.filter((candidate) => candidate.id !== playerId);
        if (room.players.length === 0) {
          this.clearTimer(code);
          await this.store.delete(code);
          this.events.playerLeft(code, playerId);
          this.events.roomClosed(code, 'ended');
          return { left: true as const };
        }
        this.ensureHost(room);
        this.events.playerLeft(code, playerId);
        await this.persistAndBroadcast(room);
        return { left: true as const };
      }

      player.left = true;
      player.connected = false;
      player.ready = false;
      player.sessionTokenHash = hashToken(`revoked:${randomToken()}`);
      this.ensureHost(room);
      this.events.playerLeft(code, playerId);

      const now = this.clock();
      if (room.phase === 'writing' || room.phase === 'chain') {
        this.fillSingleLeftSeatForCurrentStep(room, player.seat, now);
        if (countSubmittedAtStep(room.pages, room.stepIndex) >= room.totalSteps) {
          await this.advanceAfterStepCompleteLocked(room, now);
        } else {
          await this.persistAndBroadcast(room);
        }
      } else if (room.phase === 'voting') {
        await this.autoPassVotesForSeatLocked(room, player.seat, now);
      } else {
        await this.persistAndBroadcast(room);
      }
      return { left: true as const };
    });
  }

  private fillSingleLeftSeatForCurrentStep(room: AuthoritativeRoom, seat: number, now: number): void {
    const step = room.stepIndex;
    const stepType = stepTypeForStep(step);
    const page = pageForHolder(room.pages, seat, step, room.totalSteps);
    if (!page || hasEntryAtStep(page, step)) return;
    page.entries.push({
      step,
      type: stepType,
      authorSeat: seat,
      content: blankContentForStep(stepType),
      submittedAt: now,
      autoPassed: true,
    });
  }

  async restartRound(code: string, playerId: string): Promise<RoomState> {
    return this.lock.run(code, async () => {
      const room = await this.requireRoom(code);
      const player = this.requirePlayer(room, playerId);
      if (room.hostPlayerId !== player.id) throw new GameError('not_host', 'Only the host can start another round.');
      if (room.phase !== 'scoring') throw new GameError('wrong_phase', 'The round is not finished.');

      const survivors = room.players.filter((candidate) => !candidate.left).sort((a, b) => a.seat - b.seat);
      survivors.forEach((candidate, index) => {
        candidate.seat = index;
        candidate.ready = false;
        candidate.score = 0;
      });
      room.players = survivors;
      room.pages = [];
      room.ballots = [];
      room.stepIndex = 0;
      room.totalSteps = 0;
      room.deadline = null;
      // Play again keeps the same room code and session tokens; the rolling TTL applies again.
      room.graceExpiresAt = null;
      room.phase = 'lobby';
      this.ensureHost(room);
      await this.persistAndBroadcast(room);
      return toRoomState(room);
    });
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private ensureHost(room: AuthoritativeRoom): void {
    const current = room.players.find((player) => player.id === room.hostPlayerId && !player.left);
    if (current?.connected) return;
    const connected = room.players
      .filter((player) => !player.left && player.connected)
      .sort((a, b) => a.seat - b.seat)[0];
    if (connected) {
      room.hostPlayerId = connected.id;
      return;
    }
    if (!current) {
      const fallback = room.players.filter((player) => !player.left).sort((a, b) => a.seat - b.seat)[0];
      if (fallback) room.hostPlayerId = fallback.id;
    }
  }

  private async requireRoom(code: string): Promise<AuthoritativeRoom> {
    const room = await this.store.get(code);
    if (!room) throw new GameError('room_not_found', 'Room not found.');
    return room;
  }

  private requirePlayer(room: AuthoritativeRoom, playerId: string) {
    const player = room.players.find((candidate) => candidate.id === playerId && !candidate.left);
    if (!player) throw new GameError('not_in_room', 'You are not in that room.');
    return player;
  }
}
