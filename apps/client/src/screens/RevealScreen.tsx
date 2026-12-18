import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Entry, RevealPage, RoomState } from '@exquisite-chain/shared-types';
import { DrawingView } from '../components/drawing';
import { Button, ScreenHeader, cx } from '../components/ui';
import { strings } from '../content/strings';
import { endsOnGuess } from '../lib/steps';
import styles from './RevealScreen.module.css';

interface RevealScreenProps {
  room: RoomState;
  pages: RevealPage[];
  actionLabel?: string;
  onAction?: () => void;
}

function nameForSeat(room: RoomState, seat: number): string {
  return room.players.find((player) => player.seat === seat)?.name ?? strings.reveal.unknownAuthor;
}

function EntryCard({
  entry,
  authorName,
  isLast,
}: {
  entry: Entry;
  authorName: string;
  isLast: boolean;
}): JSX.Element {
  const copy = strings.reveal;
  const content = entry.content;
  const isText = typeof content === 'string';

  return (
    <article className={cx(styles.entryCard, isLast && styles.entryLast)}>
      <p className={styles.entryEyebrow}>
        {copy.entryEyebrow(entry.step, copy.entryLabels[entry.type] ?? entry.type.toUpperCase())}
      </p>

      {isText ? (
        content.trim() ? (
          <p className={styles.entryText}>{content}</p>
        ) : (
          <p className={styles.entryBlank}>{copy.blank}</p>
        )
      ) : content.strokes.length > 0 ? (
        <DrawingView
          drawing={content}
          label={copy.drawingAlt(entry.step)}
          grid="none"
          className={styles.entryDrawing}
        />
      ) : (
        <p className={styles.entryBlank}>{copy.blankDrawing}</p>
      )}

      <p className={styles.entryAuthor}>{copy.signature(authorName)}</p>
    </article>
  );
}

export function RevealScreen({ room, pages, actionLabel, onAction }: RevealScreenProps): JSX.Element {
  const copy = strings.reveal;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickerOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) setPickerOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pickerOpen]);

  const total = pages.length;
  const rawIndex = selectedId === null ? 0 : pages.findIndex((page) => page.pageId === selectedId);
  const index = rawIndex < 0 ? 0 : rawIndex;
  const page = total > 0 ? pages[Math.min(index, total - 1)] : undefined;

  const header = (
    <ScreenHeader eyebrow={copy.eyebrow} title={copy.title} lead={copy.lead} />
  );

  if (!page) {
    return (
      <>
        {header}
        <div className={cx(styles.body, styles.emptyCard)} role="status">
          {copy.empty}
        </div>
      </>
    );
  }

  const ownerName = nameForSeat(room, page.ownerSeat);
  const entries = page.entries.slice().sort((a, b) => a.step - b.step);
  const columns = Math.max(1, Math.ceil(entries.length / 2));
  const gridStyle = { '--reveal-cols': columns } as CSSProperties;
  const endsOn = endsOnGuess(room.totalSteps) ? 'GUESS' : 'DRAWING';

  const step = (delta: number) => {
    if (total < 2) return;
    const next = (index + delta + total) % total;
    const target = pages[next];
    if (target) setSelectedId(target.pageId);
    setPickerOpen(false);
  };

  return (
    <>
      {header}

      <div className={styles.controls}>
        <div className={styles.navGroup}>
          <Button
            variant="secondary"
            size="sm"
            className={styles.navBtn}
            onClick={() => step(-1)}
            disabled={total < 2}
            aria-label={copy.prevAria}
          >
            {copy.prev}
          </Button>

          <div className={styles.pickerWrap} ref={pickerRef}>
            <Button
              variant="secondary"
              size="sm"
              className={styles.pickerBtn}
              onClick={() => setPickerOpen((open) => !open)}
              aria-haspopup="listbox"
              aria-expanded={pickerOpen}
              aria-label={copy.pickerAria}
            >
              {copy.pickerButton(ownerName, index + 1, total)}
            </Button>
            {pickerOpen ? (
              <div className={styles.pickerPanel} role="listbox" aria-label={copy.pickerAria}>
                <p className={styles.pickerEyebrow}>{copy.pickerEyebrow(total)}</p>
                <div className={styles.pickerList}>
                  {pages.map((candidate, candidateIndex) => {
                    const active = candidate.pageId === page.pageId;
                    const name = nameForSeat(room, candidate.ownerSeat);
                    return (
                      <button
                        key={candidate.pageId}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={cx(styles.pickerItem, active && styles.pickerItemActive)}
                        onClick={() => {
                          setSelectedId(candidate.pageId);
                          setPickerOpen(false);
                        }}
                      >
                        <span>{copy.pickerItem(candidate.pageNumber, name)}</span>
                        {active ? <span aria-hidden="true">{copy.pickerSelected}</span> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <Button
            variant="secondary"
            size="sm"
            className={styles.navBtn}
            onClick={() => step(1)}
            disabled={total < 2}
            aria-label={copy.nextAria}
          >
            {copy.next}
          </Button>
        </div>

        {actionLabel && onAction ? (
          <Button variant="primary" className={styles.actionBtn} onClick={onAction}>
            {actionLabel}
          </Button>
        ) : null}
      </div>

      <div className={styles.cards} style={gridStyle}>
        {entries.map((entry, entryIndex) => (
          <EntryCard
            key={entry.step}
            entry={entry}
            authorName={nameForSeat(room, entry.authorSeat)}
            isLast={entryIndex === entries.length - 1}
          />
        ))}
      </div>

      <p className={styles.pageFooter}>{copy.footer(page.pageNumber, entries.length, endsOn)}</p>
    </>
  );
}
