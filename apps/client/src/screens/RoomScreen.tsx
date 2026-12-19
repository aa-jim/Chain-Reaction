import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  ConfirmModal,
  Eyebrow,
  Modal,
  SiteChrome,
  cx,
} from '../components/ui';
import ui from '../components/ui.module.css';
import { strings } from '../content/strings';
import { copyText, inviteLinkFor } from '../lib/clipboard';
import { stepTypeFor } from '../lib/steps';
import { useNow } from '../lib/useNow';
import { selectTurnView, type TurnView } from '../room/roomState';
import { useRoomSession } from '../room/useRoomSession';
import { loadSession, type StoredSession } from '../session/storage';
import { BallotScreen } from './BallotScreen';
import { LeaderboardScreen } from './LeaderboardScreen';
import { LobbyScreen } from './LobbyScreen';
import { RevealScreen } from './RevealScreen';
import { TurnScreen } from './TurnScreen';
import styles from './RoomScreen.module.css';

/** Route gate: a room needs the stored seat credentials for that room code. */
export function RoomRoute(): JSX.Element {
  const params = useParams<{ code: string }>();
  const raw = (params.code ?? '').trim().toUpperCase();
  const stored = useMemo(() => (raw ? loadSession(raw) : null), [raw]);

  if (!stored) {
    return (
      <Navigate
        to={raw ? `/join?code=${encodeURIComponent(raw)}` : '/join'}
        replace
      />
    );
  }
  return <RoomView key={raw} code={raw} stored={stored} />;
}

function screenIndexForStepType(stepType: 'sentence' | 'drawing' | 'interpretation'): number {
  if (stepType === 'sentence') return strings.screens.write;
  if (stepType === 'drawing') return strings.screens.draw;
  return strings.screens.interpret;
}

function RoomView({ code, stored }: { code: string; stored: StoredSession }): JSX.Element {
  const navigate = useNavigate();

  const handleRoomClosed = useCallback(
    (reason: 'expired' | 'ended') => {
      navigate('/', { replace: true, state: { roomClosed: reason } });
    },
    [navigate],
  );
  const handleLeft = useCallback(() => {
    navigate('/', { replace: true });
  }, [navigate]);

  const session = useRoomSession({
    code,
    session: stored,
    onRoomClosed: handleRoomClosed,
    onLeft: handleLeft,
  });
  const { state } = session;

  const [menuOpen, setMenuOpen] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'failed'>('idle');
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const copyTimer = useRef<number | null>(null);
  const now = useNow(250);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (menuOpen) return;
    setCopyState('idle');
  }, [menuOpen]);

  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const room = state.room;
  const me = room?.players.find((player) => player.id === stored.playerId) ?? null;
  const isHost = Boolean(room && me && room.hostPlayerId === me.id);
  const seatMissing = room !== null && me === null;

  const showReplaced = state.replaced;
  const showFailed = !showReplaced && (state.gate === 'failed' || (state.gate === 'ready' && seatMissing));
  const showJoining = !showReplaced && !showFailed && state.gate === 'joining';
  const showReconnecting =
    !showReplaced && !showFailed && state.gate === 'ready' && state.reconnecting;
  const overlay = showReplaced
    ? 'replaced'
    : showFailed
      ? 'failed'
      : showJoining
        ? 'joining'
        : showReconnecting
          ? 'reconnecting'
          : null;

  const copyInvite = async () => {
    const ok = await copyText(inviteLinkFor(code));
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    if (!ok) {
      setCopyState('failed');
      return;
    }
    setCopyState('done');
    copyTimer.current = window.setTimeout(() => setCopyState('idle'), 2800);
  };

  const confirmLeave = async () => {
    if (leaving) return;
    setLeaving(true);
    setLeaveError(null);
    const failure = await session.leaveRoom();
    if (failure) {
      setLeaving(false);
      setLeaveError(strings.leave.error);
    }
  };

  // -------------------------------------------------------------------------
  // Active screen
  // -------------------------------------------------------------------------
  let index: number = strings.screens.lobby;
  let body: ReactNode = null;

  if (room && me) {
    if (room.phase === 'lobby') {
      index = strings.screens.lobby;
      body = (
        <LobbyScreen
          room={room}
          me={me}
          isHost={isHost}
          onReady={session.setReady}
          onStart={session.startGame}
        />
      );
    } else if (room.phase === 'writing' || room.phase === 'chain') {
      const turnView: TurnView = selectTurnView(state, now);
      if (turnView.kind === 'task') {
        index = screenIndexForStepType(turnView.assignment.stepType);
      } else if (turnView.kind === 'receipt') {
        index = strings.screens.receipt;
      } else {
        index = screenIndexForStepType(stepTypeFor(room.stepIndex));
      }
      body = (
        <TurnScreen
          room={room}
          turnView={turnView}
          now={now}
          submitEntry={session.submitEntry}
        />
      );
    } else if (room.phase === 'reveal') {
      index = strings.screens.reveal;
      body = <RevealScreen room={room} pages={state.revealPages} />;
    } else if (room.phase === 'voting') {
      if (state.voteView === 'ballot') {
        index = strings.screens.ballot;
        body = (
          <BallotScreen
            room={room}
            meSeat={me.seat}
            votingOpen={state.votingOpen}
            votingStatus={state.votingStatus}
            pages={state.revealPages}
            choices={state.choices}
            onSubmitVote={session.submitVote}
          />
        );
      } else {
        index = strings.screens.reveal;
        body = (
          <RevealScreen
            room={room}
            pages={state.revealPages}
            actionLabel={strings.reveal.goToVoting}
            onAction={session.goToBallot}
          />
        );
      }
    } else if (room.phase === 'scoring') {
      if (state.scoreView === 'reveal') {
        index = strings.screens.reveal;
        body = (
          <RevealScreen
            room={room}
            pages={state.revealPages}
            actionLabel={strings.reveal.backToScorecard}
            onAction={session.goToScorecard}
          />
        );
      } else if (state.scoring) {
        index = strings.screens.leaderboard;
        body = (
          <LeaderboardScreen
            room={room}
            scoring={state.scoring}
            meId={me.id}
            isHost={isHost}
            onRestart={session.restartRound}
            onBackToReveal={session.goToScoreReveal}
          />
        );
      } else {
        index = strings.screens.leaderboard;
        body = (
          <div className={cx(ui.loaderCard, styles.loadingCard)} role="status">
            <span className={ui.loaderDots} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>{strings.common.tallying}</span>
          </div>
        );
      }
    }
  } else if (state.gate === 'ready') {
    body = (
      <div className={cx(ui.loaderCard, styles.loadingCard)} role="status">
        <span className={ui.loaderDots} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>{strings.reconnect.connectedTo}</span>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Room menu (masthead right)
  // -------------------------------------------------------------------------
  const roomMenu = (
    <div className={styles.menuWrap} ref={menuRef}>
      <Button
        variant="secondary"
        size="md"
        className={styles.menuBtn}
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
      >
        {strings.common.roomMenu}
      </Button>
      {menuOpen ? (
        <div className={styles.menuPanel} role="dialog" aria-label={strings.common.roomMenu}>
          <p className={styles.menuEyebrow}>
            {strings.roomMenu.eyebrow(room?.code ?? code)}
          </p>
          {me ? (
            <p className={styles.menuWho}>
              {me.name}
              {isHost ? strings.roomMenu.hostSuffix : ''}
            </p>
          ) : null}
          <div className={styles.menuItems}>
            <button
              type="button"
              className={styles.menuItem}
              onClick={() => void copyInvite()}
            >
              {copyState === 'done' ? strings.roomMenu.copyLinkDone : strings.common.copyInviteLink}
            </button>
            {copyState === 'failed' ? (
              <p className={styles.menuError} role="alert">
                {strings.roomMenu.copyLinkFailed}
              </p>
            ) : null}
            <button
              type="button"
              className={styles.menuItem}
              onClick={() => {
                setMenuOpen(false);
                navigate('/how-to-play');
              }}
            >
              {strings.common.howToPlay}
            </button>
            <button
              type="button"
              className={styles.menuItem}
              onClick={() => {
                setMenuOpen(false);
                setLeaveError(null);
                setLeaveOpen(true);
              }}
            >
              {strings.common.leaveRoom}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      <SiteChrome
        meta={{ kind: 'room', code: room?.code ?? code }}
        right={roomMenu}
        index={index}
      >
        {body}
      </SiteChrome>

      {overlay === 'reconnecting' || overlay === 'joining' ? (
        <Modal labelledBy="reconnect-title" dismissOnScrim={false}>
          <Eyebrow className={ui.modalEyebrow}>{strings.reconnect.eyebrow}</Eyebrow>
          <h2 id="reconnect-title" className={ui.modalTitle}>
            {strings.reconnect.reconnectingTitle}
          </h2>
          <p className={ui.modalBody}>
            {me
              ? strings.reconnect.reconnectingBody(me.name)
              : strings.reconnect.reconnectingBodyUnknown}
          </p>
          <div className={ui.modalActions}>
            <Button variant="primary" block disabled>
              {strings.reconnect.reconnectingButton}
            </Button>
            <Button variant="secondary" block onClick={() => navigate('/')}>
              {strings.reconnect.backToCover}
            </Button>
          </div>
        </Modal>
      ) : null}

      {overlay === 'failed' ? (
        <Modal labelledBy="reconnect-failed-title" dismissOnScrim={false}>
          <Eyebrow className={ui.modalEyebrow}>{strings.reconnect.eyebrow}</Eyebrow>
          <h2 id="reconnect-failed-title" className={ui.modalTitle}>
            {strings.reconnect.failedTitle}
          </h2>
          <p className={ui.modalBody}>{strings.reconnect.failedBody}</p>
          <div className={ui.modalActions}>
            <Button variant="primary" block onClick={session.retryReconnect}>
              {strings.reconnect.tryAgain}
            </Button>
            <Button variant="secondary" block onClick={() => navigate('/')}>
              {strings.reconnect.returnToCover}
            </Button>
          </div>
        </Modal>
      ) : null}

      {overlay === 'replaced' ? (
        <Modal labelledBy="replaced-title" dismissOnScrim={false}>
          <Eyebrow className={ui.modalEyebrow}>{strings.reconnect.eyebrow}</Eyebrow>
          <h2 id="replaced-title" className={ui.modalTitle}>
            {strings.reconnect.replacedTitle}
          </h2>
          <p className={ui.modalBody}>{strings.reconnect.replacedBody}</p>
          <div className={ui.modalActions}>
            <Button variant="primary" block onClick={() => navigate('/')}>
              {strings.reconnect.returnToCover}
            </Button>
          </div>
        </Modal>
      ) : null}

      {leaveOpen ? (
        <ConfirmModal
          title={strings.leave.title}
          body={strings.leave.body}
          confirmLabel={leaving ? strings.leave.leaving : strings.leave.leave}
          cancelLabel={strings.leave.stay}
          busy={leaving}
          error={leaveError}
          onConfirm={() => void confirmLeave()}
          onCancel={() => {
            if (leaving) return;
            setLeaveOpen(false);
            setLeaveError(null);
          }}
        />
      ) : null}
    </>
  );
}
