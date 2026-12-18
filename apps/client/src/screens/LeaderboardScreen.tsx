import { useState } from 'react';
import {
  CATEGORY_RULES,
  VOTING_CATEGORIES,
  type AppError,
  type RoomState,
  type ScoringResult,
} from '@exquisite-chain/shared-types';
import { Badge, Button, Eyebrow, ScreenHeader, SeatInsignia, cx } from '../components/ui';
import { strings } from '../content/strings';
import styles from './LeaderboardScreen.module.css';

interface LeaderboardScreenProps {
  room: RoomState;
  scoring: ScoringResult;
  meId: string;
  isHost: boolean;
  onRestart: () => Promise<AppError | null>;
  onBackToReveal: () => void;
}

interface AwardView {
  category: string;
  title: string;
  awardee: string;
  chip: string | null;
  hasVotes: boolean;
}

function buildAwards(room: RoomState, scoring: ScoringResult): AwardView[] {
  const copy = strings.leaderboard;
  const nameForSeat = (seat: number): string =>
    room.players.find((player) => player.seat === seat)?.name ?? strings.reveal.unknownAuthor;

  return VOTING_CATEGORIES.map((category) => {
    const events = scoring.scoreEvents.filter((event) => event.category === category);
    const seats: number[] = [];
    for (const event of events) {
      if (!seats.includes(event.playerSeat)) seats.push(event.playerSeat);
    }
    seats.sort((a, b) => a - b);
    const points = events[0]?.points ?? CATEGORY_RULES[category].points;
    const tied = seats.length > 1;
    const hasVotes = seats.length > 0;
    const awardee = hasVotes
      ? `${seats.map(nameForSeat).join(' & ')}${tied ? copy.tied : ''}`
      : copy.noVotes;
    const chip = hasVotes ? (tied ? copy.pointsEach(points) : copy.pointsSingle(points)) : null;
    return {
      category,
      title: copy.awards[category],
      awardee,
      chip,
      hasVotes,
    };
  });
}

export function LeaderboardScreen({
  room,
  scoring,
  meId,
  isHost,
  onRestart,
  onBackToReveal,
}: LeaderboardScreenProps): JSX.Element {
  const copy = strings.leaderboard;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = scoring.leaderboard.slice().sort((a, b) => a.rank - b.rank || a.seat - b.seat);
  const awards = buildAwards(room, scoring);

  const restart = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const failure = await onRestart();
    setBusy(false);
    if (failure) {
      setError(
        failure.code === 'not_host' ? copy.restartErrors.not_host : copy.restartErrors.default,
      );
    }
  };

  return (
    <>
      <ScreenHeader eyebrow={copy.eyebrow} title={copy.title} lead={copy.lead} />

      {!isHost ? (
        <section className={styles.nextRound} aria-label={copy.nextRoundEyebrow}>
          <Eyebrow className={styles.nextRoundEyebrow}>{copy.nextRoundEyebrow}</Eyebrow>
          <p className={styles.nextRoundBody}>{copy.nextRoundBody}</p>
        </section>
      ) : null}

      <div className={styles.split}>
        <section className={styles.tableCard} aria-label={copy.finalRank}>
          <div className={styles.tableHead} aria-hidden="true">
            <span className={styles.headLabel}>{copy.finalRank}</span>
            <span className={styles.headLabel}>{copy.points}</span>
          </div>

          {rows.length === 0 ? (
            <p className={styles.empty}>{copy.emptyLeaderboard}</p>
          ) : (
            <ol className={styles.rows}>
              {rows.map((row) => {
                const isMe = row.playerId === meId;
                return (
                  <li key={row.playerId} className={cx(styles.row, row.rank <= 3 && styles.rowTop)}>
                    <span className={styles.rank}>{row.displayRank}</span>
                    <SeatInsignia seat={row.seat} />
                    <span className={styles.name}>
                      {isMe ? `${row.name}${copy.you}` : row.name}
                    </span>
                    <span className={styles.points}>{String(row.points).padStart(2, '0')}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <aside className={styles.tickets} aria-label={copy.awardTickets}>
          <Eyebrow tone="muted" className={styles.ticketsEyebrow}>
            {copy.awardTickets}
          </Eyebrow>
          <ul className={styles.awardList}>
            {awards.map((award) => (
              <li key={award.category} className={styles.award}>
                <div className={styles.awardText}>
                  <p className={styles.awardTitle}>{award.title}</p>
                  <p className={cx(styles.awardName, !award.hasVotes && styles.awardNameMuted)}>
                    {award.awardee}
                  </p>
                </div>
                {award.chip ? (
                  <Badge tone="paper" className={styles.awardChip}>
                    {award.chip}
                  </Badge>
                ) : null}
              </li>
            ))}
          </ul>
          <p className={styles.tieNote}>{copy.tieNote}</p>
        </aside>
      </div>

      {error ? (
        <p className={styles.errorText} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.actions}>
        {isHost ? (
          <Button
            variant="primary"
            className={styles.playAgain}
            onClick={() => void restart()}
            disabled={busy}
          >
            {busy ? copy.playingAgain : copy.playAgain}
          </Button>
        ) : (
          <Button variant="cream" className={styles.waitingBtn} disabled>
            {copy.waitingForHost}
          </Button>
        )}
        <Button variant="secondary" className={styles.backBtn} onClick={onBackToReveal}>
          {copy.backToReveal}
        </Button>
      </div>
    </>
  );
}
