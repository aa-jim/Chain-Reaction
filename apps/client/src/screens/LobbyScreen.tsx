import { useEffect, useRef, useState } from 'react';
import {
  MIN_PLAYERS,
  type AppError,
  type PlayerView,
  type RoomState,
} from '@exquisite-chain/shared-types';
import {
  Badge,
  Button,
  Eyebrow,
  ScreenHeader,
  SeatInsignia,
  cx,
} from '../components/ui';
import ui from '../components/ui.module.css';
import { strings } from '../content/strings';
import { copyText, inviteLinkFor } from '../lib/clipboard';
import styles from './LobbyScreen.module.css';

interface LobbyScreenProps {
  room: RoomState;
  me: PlayerView;
  isHost: boolean;
  onReady: (ready: boolean) => Promise<AppError | null>;
  onStart: () => Promise<AppError | null>;
}

function startErrorText(code: string): string {
  const map = strings.lobby.startErrors;
  if (code === 'not_enough_players') return map.not_enough_players;
  if (code === 'not_all_ready') return map.not_all_ready;
  if (code === 'not_host') return map.not_host;
  return map.default;
}

export function LobbyScreen({ room, me, isHost, onReady, onStart }: LobbyScreenProps): JSX.Element {
  const copy = strings.lobby;
  const common = strings.common;
  const players = room.players.slice().sort((a, b) => a.seat - b.seat);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [copyError, setCopyError] = useState(false);
  const [busyReady, setBusyReady] = useState(false);
  const [busyStart, setBusyStart] = useState(false);
  const [readyError, setReadyError] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const copyTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  // If the host changes the game phase, clear transient errors on unmount-like state changes.
  useEffect(() => {
    setStartError(null);
  }, [room.phase]);

  const handleCopy = async (kind: 'code' | 'link') => {
    const value = kind === 'code' ? room.code : inviteLinkFor(room.code);
    const ok = await copyText(value);
    if (!ok) {
      setCopyError(true);
      setCopied(null);
      return;
    }
    setCopyError(false);
    setCopied(kind);
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(null), 4500);
  };

  const toggleReady = async () => {
    if (busyReady) return;
    setReadyError(null);
    setBusyReady(true);
    const error = await onReady(!me.ready);
    setBusyReady(false);
    if (error) setReadyError(strings.common.genericError);
  };

  const start = async () => {
    if (busyStart) return;
    setStartError(null);
    setBusyStart(true);
    const error = await onStart();
    setBusyStart(false);
    if (error) setStartError(startErrorText(error.code));
  };

  const total = players.length;
  const offline = players.some((player) => !player.connected);
  const readyCount = players.filter((player) => player.ready && player.connected && !player.left).length;
  const canStart =
    total >= MIN_PLAYERS && players.every((player) => !player.left && player.connected && player.ready);

  let progressText: string;
  if (total < MIN_PLAYERS) progressText = copy.needMorePlayers(MIN_PLAYERS - total);
  else if (offline) progressText = copy.waitingOnConnections;
  else progressText = copy.playersReady(readyCount, total);

  const occupied = new Map(players.map((player) => [player.seat, player]));
  const seats = Array.from({ length: room.maxPlayers }, (_, seat) => seat);

  return (
    <>
      <ScreenHeader eyebrow={copy.eyebrow} title={copy.title} lead={copy.lead} />
      <div className={cx(ui.split, styles.split)}>
        <section className={styles.tableCard} aria-label={copy.tableLabel}>
          <div className={styles.tableHead}>
            <span className={styles.tableLabel}>{copy.tableLabel}</span>
            <Badge tone="paper">{copy.seats(total, room.maxPlayers)}</Badge>
          </div>
          <ul className={styles.rows}>
            {seats.map((seat) => {
              const player = occupied.get(seat);
              if (!player) {
                return (
                  <li key={`open-${seat}`} className={cx(styles.row, styles.rowOpen)}>
                    <SeatInsignia seat={-1} muted />
                    <div className={styles.who}>
                      <p className={styles.name}>{common.openSeat}</p>
                      <p className={styles.sub}>{common.openSeatStatus}</p>
                    </div>
                    <Badge tone="paper" className={styles.badgeOpen}>
                      {common.open}
                    </Badge>
                  </li>
                );
              }
              const isMe = player.id === me.id;
              const isSeatHost = player.id === room.hostPlayerId;
              const baseLabel = isSeatHost ? common.host : common.seatLabel(player.seat);
              const subLabel = isMe ? `${baseLabel} · ${common.you}` : baseLabel;
              const ready = player.ready && player.connected && !player.left;
              return (
                <li key={player.id} className={styles.row}>
                  <SeatInsignia seat={player.seat} />
                  <div className={styles.who}>
                    <p className={styles.name}>{player.name}</p>
                    <p className={styles.sub}>{subLabel}</p>
                  </div>
                  {player.left ? (
                    <Badge tone="peach">{common.left}</Badge>
                  ) : !player.connected ? (
                    <Badge tone="peach">{common.offline}</Badge>
                  ) : ready ? (
                    <Badge tone="moss">{common.ready}</Badge>
                  ) : (
                    <Badge tone="paper" className={styles.badgeOpen}>
                      {common.notReady}
                    </Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <aside className={styles.ticket} aria-label={copy.inviteEyebrow}>
          <Eyebrow className={styles.ticketEyebrow}>{copy.inviteEyebrow}</Eyebrow>
          <p className={styles.code} data-testid="room-code">
            {room.code}
          </p>
          <p className={styles.ticketDesc}>{copy.inviteDesc}</p>

          <div className={styles.copyArea} aria-live="polite">
            {copied ? (
              <div className={styles.copyFeedback} role="status">
                <p className={styles.copyDone}>
                  {copied === 'code' ? copy.copyCodeDone(room.code) : copy.copyLinkDone}
                </p>
                <p className={styles.copyHint}>
                  {copied === 'code' ? copy.copyCodeHint : copy.copyLinkHint}
                </p>
              </div>
            ) : (
              <div className={styles.copyRow}>
                <Button
                  variant="secondary"
                  size="sm"
                  className={styles.copyBtn}
                  onClick={() => void handleCopy('code')}
                >
                  {copy.copyCode}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className={styles.copyBtn}
                  onClick={() => void handleCopy('link')}
                >
                  {copy.copyLink}
                </Button>
              </div>
            )}
            {copyError ? (
              <p className={ui.errorText} role="alert">
                {copy.copyFailed}
              </p>
            ) : null}
          </div>

          <hr className={styles.ticketRule} />

          {isHost ? (
            <Button
              variant="primary"
              block
              className={styles.startBtn}
              onClick={() => void start()}
              disabled={busyStart || !canStart}
            >
              {busyStart ? copy.startBusy : copy.startGame}
            </Button>
          ) : (
            <Button variant="primary" block className={styles.startBtn} disabled>
              {copy.waitingForHost}
            </Button>
          )}
          <Button
            variant="secondary"
            block
            className={styles.readyBtn}
            onClick={() => void toggleReady()}
            disabled={busyReady}
          >
            {me.ready ? copy.readyChange : copy.markReady}
          </Button>

          <p className={styles.progress} role="status">
            {progressText}
          </p>
          {startError ? (
            <p className={cx(ui.errorText, styles.errorSpace)} role="alert">
              {startError}
            </p>
          ) : null}
          {readyError ? (
            <p className={cx(ui.errorText, styles.errorSpace)} role="alert">
              {readyError}
            </p>
          ) : null}
        </aside>
      </div>
    </>
  );
}
