import { useCallback, useEffect, useReducer, useRef } from 'react';
import type {
  AppError,
  EntryContent,
  RevealPage,
  RoomState,
  ScoringResult,
  SubmitEntryResult,
  TurnAssignment,
  TurnReceipt,
  VoteCategory,
  VotingOpen,
  VotingSubmitted,
} from '@exquisite-chain/shared-types';
import { getSocket } from '../lib/socket';
import { clearSession, type StoredSession } from '../session/storage';
import { initialRoomClientState, roomReducer, type RoomClientState } from './roomState';

/** Number of mounted room views; the shared socket disconnects only when the last one unmounts. */
let mountedRoomViews = 0;

export type SubmitEntryOutcome =
  | { ok: true; receipt: TurnReceipt }
  | { ok: false; error: AppError };

export type SubmitVoteOutcome =
  | { ok: true; status: VotingSubmitted }
  | { ok: false; error: AppError };

export interface RoomSessionOptions {
  code: string;
  session: StoredSession;
  onRoomClosed: (reason: 'expired' | 'ended') => void;
  onLeft: () => void;
}

export interface RoomSession {
  state: RoomClientState;
  retryReconnect: () => void;
  setReady: (ready: boolean) => Promise<AppError | null>;
  startGame: () => Promise<AppError | null>;
  restartRound: () => Promise<AppError | null>;
  leaveRoom: () => Promise<AppError | null>;
  submitEntry: (pageId: string, content: EntryContent) => Promise<SubmitEntryOutcome>;
  submitVote: (
    category: VoteCategory,
    targetPageId: string,
    targetEntryStep?: number,
  ) => Promise<SubmitVoteOutcome>;
  goToBallot: () => void;
  goToScoreReveal: () => void;
  goToScorecard: () => void;
}

const LEFT_ERRORS = new Set(['not_in_room', 'room_not_found', 'session_invalid']);

/**
 * Binds this browser tab's shared socket to one room seat.
 * - Initial mount: `player:reconnect` → gate `ready` (or `failed`).
 * - Socket drop after joining: overlay state via `reconnecting`; the socket's `connect` event
 *   re-emits `player:reconnect`, and the server replays the private events for the current phase.
 * - `session:replaced` is terminal for this tab.
 */
export function useRoomSession({
  code,
  session,
  onRoomClosed,
  onLeft,
}: RoomSessionOptions): RoomSession {
  const [state, dispatch] = useReducer(roomReducer, initialRoomClientState);
  const socket = getSocket();
  const replacedRef = useRef(false);
  const leavingRef = useRef(false);
  const callbacksRef = useRef({ onRoomClosed, onLeft });
  callbacksRef.current = { onRoomClosed, onLeft };

  const { playerId, sessionToken } = session;

  const attemptReconnect = useCallback(() => {
    if (replacedRef.current || leavingRef.current) return;
    socket.emit(
      'player:reconnect',
      { code, playerId, sessionToken },
      (result) => {
        if (replacedRef.current || leavingRef.current) return;
        if (result.ok) dispatch({ type: 'gate-ready' });
        else dispatch({ type: 'gate-failed', code: result.error.code });
      },
    );
  }, [socket, code, playerId, sessionToken]);

  useEffect(() => {
    mountedRoomViews += 1;
    leavingRef.current = false;

    const onConnect = () => {
      attemptReconnect();
    };
    const onDisconnect = () => {
      if (!replacedRef.current && !leavingRef.current) dispatch({ type: 'socket-lost' });
    };
    const onRoomState = (room: RoomState) => dispatch({ type: 'room-state', state: room });
    const onAssignment = (assignment: TurnAssignment) =>
      dispatch({ type: 'turn-assignment', assignment });
    const onSubmitted = (receipt: TurnReceipt) =>
      dispatch({ type: 'turn-receipt', receipt, now: Date.now() });
    const onAutoPassed = (receipt: TurnReceipt) =>
      dispatch({ type: 'turn-receipt', receipt: { ...receipt, autoPassed: true }, now: Date.now() });
    const onRevealPage = (page: RevealPage) => dispatch({ type: 'reveal-page', page });
    const onVotingOpen = (voting: VotingOpen) => dispatch({ type: 'voting-open', voting });
    const onVotingSubmitted = (status: VotingSubmitted) =>
      dispatch({ type: 'voting-status', status });
    const onScoring = (result: ScoringResult) => dispatch({ type: 'scoring', result });
    const onReplaced = () => {
      replacedRef.current = true;
      dispatch({ type: 'replaced' });
    };
    const onClosed = (payload: { reason: 'expired' | 'ended' }) => {
      if (leavingRef.current) return;
      clearSession(code);
      callbacksRef.current.onRoomClosed(payload.reason);
    };
    const onLeft = () => {
      // Sent only to the player who left; the explicit leave flow owns navigation.
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onRoomState);
    socket.on('turn:assignment', onAssignment);
    socket.on('turn:submitted', onSubmitted);
    socket.on('turn:auto_passed', onAutoPassed);
    socket.on('reveal:page', onRevealPage);
    socket.on('voting:open', onVotingOpen);
    socket.on('voting:submitted', onVotingSubmitted);
    socket.on('scoring:result', onScoring);
    socket.on('session:replaced', onReplaced);
    socket.on('room:closed', onClosed);
    socket.on('room:left', onLeft);

    if (socket.connected) {
      attemptReconnect();
    } else {
      socket.connect();
    }

    return () => {
      mountedRoomViews -= 1;
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onRoomState);
      socket.off('turn:assignment', onAssignment);
      socket.off('turn:submitted', onSubmitted);
      socket.off('turn:auto_passed', onAutoPassed);
      socket.off('reveal:page', onRevealPage);
      socket.off('voting:open', onVotingOpen);
      socket.off('voting:submitted', onVotingSubmitted);
      socket.off('scoring:result', onScoring);
      socket.off('session:replaced', onReplaced);
      socket.off('room:closed', onClosed);
      socket.off('room:left', onLeft);
      // Defer so React StrictMode's mount → cleanup → mount cycle does not drop the connection.
      window.setTimeout(() => {
        if (mountedRoomViews === 0) socket.disconnect();
      }, 0);
    };
  }, [socket, code, attemptReconnect]);

  const retryReconnect = useCallback(() => {
    dispatch({ type: 'retry' });
    if (socket.connected) attemptReconnect();
    else socket.connect();
  }, [socket, attemptReconnect]);

  const setReady = useCallback(
    (ready: boolean) =>
      new Promise<AppError | null>((resolve) => {
        socket.emit('room:ready', { ready }, (result) => {
          if (result.ok) {
            dispatch({ type: 'room-state', state: result.data.room });
            resolve(null);
          } else {
            resolve(result.error);
          }
        });
      }),
    [socket],
  );

  const startGame = useCallback(
    () =>
      new Promise<AppError | null>((resolve) => {
        socket.emit('room:start', {}, (result) => {
          if (result.ok) {
            dispatch({ type: 'room-state', state: result.data.room });
            resolve(null);
          } else {
            resolve(result.error);
          }
        });
      }),
    [socket],
  );

  const restartRound = useCallback(
    () =>
      new Promise<AppError | null>((resolve) => {
        socket.emit('room:restart', {}, (result) => {
          if (result.ok) {
            dispatch({ type: 'room-state', state: result.data.room });
            resolve(null);
          } else {
            resolve(result.error);
          }
        });
      }),
    [socket],
  );

  const leaveRoom = useCallback(
    () =>
      new Promise<AppError | null>((resolve) => {
        leavingRef.current = true;
        socket.emit('room:leave', {}, (result) => {
          if (result.ok || LEFT_ERRORS.has(result.error.code)) {
            clearSession(code);
            callbacksRef.current.onLeft();
            resolve(null);
            return;
          }
          leavingRef.current = false;
          resolve(result.error);
        });
      }),
    [socket, code],
  );

  const submitEntry = useCallback(
    (pageId: string, content: EntryContent) =>
      new Promise<SubmitEntryOutcome>((resolve) => {
        socket.emit('entry:submit', { pageId, content }, (result) => {
          if (result.ok) {
            const data = result.data as SubmitEntryResult;
            // `turn:submitted` already carried this receipt before the ack. Dispatching again here
            // could arrive after the next step's assignment (last submitter) and overwrite it.
            resolve({ ok: true, receipt: data.receipt });
          } else {
            resolve({ ok: false, error: result.error });
          }
        });
      }),
    [socket],
  );

  const submitVote = useCallback(
    (category: VoteCategory, targetPageId: string, targetEntryStep?: number) =>
      new Promise<SubmitVoteOutcome>((resolve) => {
        // Optimistic local pick so the locked row paints without a flash; rolled back on failure.
        dispatch({
          type: 'vote-choice',
          category,
          choice: { pageId: targetPageId, ...(targetEntryStep !== undefined ? { entryStep: targetEntryStep } : {}) },
        });
        socket.emit(
          'vote:submit',
          { category, targetPageId, ...(targetEntryStep !== undefined ? { targetEntryStep } : {}) },
          (result) => {
            if (result.ok) {
              dispatch({ type: 'voting-status', status: result.data.voting });
              resolve({ ok: true, status: result.data.voting });
            } else {
              if (result.error.code !== 'already_voted') dispatch({ type: 'clear-vote-choice', category });
              resolve({ ok: false, error: result.error });
            }
          },
        );
      }),
    [socket],
  );

  const goToBallot = useCallback(() => dispatch({ type: 'vote-view', view: 'ballot' }), []);
  const goToScoreReveal = useCallback(() => dispatch({ type: 'score-view', view: 'reveal' }), []);
  const goToScorecard = useCallback(() => dispatch({ type: 'score-view', view: 'leaderboard' }), []);

  return {
    state,
    retryReconnect,
    setReady,
    startGame,
    restartRound,
    leaveRoom,
    submitEntry,
    submitVote,
    goToBallot,
    goToScoreReveal,
    goToScorecard,
  };
}
