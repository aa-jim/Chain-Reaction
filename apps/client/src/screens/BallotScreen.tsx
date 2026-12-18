import { useEffect, useRef, useState } from 'react';
import {
  CATEGORY_RULES,
  VOTING_CATEGORIES,
  type DrawingPayload,
  type RevealPage,
  type RoomState,
  type VoteCategory,
  type VotingOpen,
  type VotingSubmitted,
} from '@exquisite-chain/shared-types';
import { DrawingView } from '../components/drawing';
import { Badge, Button, Eyebrow, ScreenHeader, cx } from '../components/ui';
import ui from '../components/ui.module.css';
import { strings } from '../content/strings';
import type { BallotChoice } from '../room/roomState';
import type { SubmitVoteOutcome } from '../room/useRoomSession';
import styles from './BallotScreen.module.css';

interface BallotScreenProps {
  room: RoomState;
  meSeat: number;
  votingOpen: VotingOpen | null;
  votingStatus: VotingSubmitted | null;
  pages: RevealPage[];
  choices: Partial<Record<VoteCategory, BallotChoice>>;
  onSubmitVote: (
    category: VoteCategory,
    targetPageId: string,
    targetEntryStep?: number,
  ) => Promise<SubmitVoteOutcome>;
}

type BallotRow =
  | { key: string; kind: 'page'; own: boolean; pageId: string; text: string }
  | {
      key: string;
      kind: 'drawing';
      own: false;
      pageId: string;
      entryStep: number;
      drawing: DrawingPayload;
    }
  | {
      key: string;
      kind: 'interpretation';
      own: false;
      pageId: string;
      entryStep: number;
      text: string;
    };

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function letterFor(index: number): string {
  return LETTERS[index] ?? String(index + 1);
}

function isEntryCategory(category: VoteCategory): boolean {
  return category === 'funniest_drawing' || category === 'funniest_interpretation';
}

/** Builds the display rows for one category, interleaving the voter's own page for page-level awards. */
function buildRows(
  category: VoteCategory,
  votingOpen: VotingOpen,
  pages: RevealPage[],
  meSeat: number,
): BallotRow[] {
  const candidateCopy = strings.ballot.candidate;
  const categories = votingOpen.categories;
  const pageNumberById = new Map(pages.map((page) => [page.pageId, page.pageNumber]));

  if (category === 'funniest_drawing') {
    return categories.funniest_drawing.map((candidate) => ({
      key: `d:${candidate.pageId}:${candidate.entryStep}`,
      kind: 'drawing' as const,
      own: false as const,
      pageId: candidate.pageId,
      entryStep: candidate.entryStep,
      drawing: candidate.drawing,
    }));
  }

  if (category === 'funniest_interpretation') {
    return categories.funniest_interpretation.map((candidate) => ({
      key: `i:${candidate.pageId}:${candidate.entryStep}`,
      kind: 'interpretation' as const,
      own: false as const,
      pageId: candidate.pageId,
      entryStep: candidate.entryStep,
      text: candidate.text,
    }));
  }

  const describePage = (
    openingRaw: string,
    endpoint: { type: 'drawing'; drawing: DrawingPayload } | { type: 'text'; text: string },
  ): string => {
    const opening = openingRaw.trim() || candidateCopy.openingFallback;
    if (category === 'funniest_page') {
      if (endpoint.type === 'drawing') {
        return endpoint.drawing.strokes.length > 0
          ? candidateCopy.fromToDrawing(opening)
          : candidateCopy.fromTo(opening, candidateCopy.blankPage);
      }
      return candidateCopy.fromTo(opening, endpoint.text.trim() || candidateCopy.blankPage);
    }
    if (endpoint.type === 'drawing') {
      return endpoint.drawing.strokes.length > 0
        ? candidateCopy.transformationDrawing(opening)
        : candidateCopy.transformation(opening, candidateCopy.blankPage);
    }
    return candidateCopy.transformation(opening, endpoint.text.trim() || candidateCopy.blankPage);
  };

  const rows: Array<{ sortKey: number; order: number; row: BallotRow }> = [];

  const pageCandidates = category === 'funniest_page' ? categories.funniest_page : categories.unexpected_transformation;
  pageCandidates.forEach((candidate, order) => {
    const final = candidate.finalEntry;
    const text = describePage(
      candidate.openingText,
      final.type === 'drawing' ? { type: 'drawing', drawing: final.drawing } : { type: 'text', text: final.text },
    );
    rows.push({
      sortKey: pageNumberById.get(candidate.pageId) ?? 1000 + order,
      order,
      row: { key: `p:${candidate.pageId}`, kind: 'page', own: false, pageId: candidate.pageId, text },
    });
  });

  const ownPage = pages.find((page) => page.ownerSeat === meSeat);
  if (ownPage) {
    const entries = ownPage.entries.slice().sort((a, b) => a.step - b.step);
    const opening = entries[0]?.content;
    const last = entries[entries.length - 1]?.content;
    const openingText = typeof opening === 'string' ? opening : '';
    let endpoint: { type: 'drawing'; drawing: DrawingPayload } | { type: 'text'; text: string } = {
      type: 'text',
      text: '',
    };
    if (typeof last === 'string') {
      endpoint = { type: 'text', text: last };
    } else if (last) {
      endpoint = { type: 'drawing', drawing: last };
    }
    const text = describePage(openingText, endpoint);
    rows.push({
      sortKey: ownPage.pageNumber,
      order: 900 + ownPage.pageNumber,
      row: { key: `p:${ownPage.pageId}`, kind: 'page', own: true, pageId: ownPage.pageId, text },
    });
  }

  rows.sort((a, b) => a.sortKey - b.sortKey || a.order - b.order);
  return rows.map((entry) => entry.row);
}

export function BallotScreen({
  room,
  meSeat,
  votingOpen,
  votingStatus,
  pages,
  choices,
  onSubmitVote,
}: BallotScreenProps): JSX.Element {
  const copy = strings.ballot;
  const submitted = votingStatus?.submittedCategories ?? [];
  const [active, setActive] = useState<VoteCategory>(() => {
    const firstOpen = VOTING_CATEGORIES.find((category) => !submitted.includes(category));
    return firstOpen ?? 'funniest_page';
  });
  const [pending, setPending] = useState<Partial<Record<VoteCategory, BallotChoice>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const statusSeen = useRef(votingStatus !== null);

  useEffect(() => {
    if (statusSeen.current) return;
    if (votingStatus === null) return;
    statusSeen.current = true;
    const next = VOTING_CATEGORIES.find((category) => !votingStatus.submittedCategories.includes(category));
    if (next) setActive(next);
  }, [votingStatus]);

  const header = (badgeText: string) => (
    <ScreenHeader
      eyebrow={copy.eyebrow}
      title={copy.title}
      lead={copy.lead}
      badge={<Badge tone="ochre">{badgeText}</Badge>}
    />
  );

  const totalCategories = VOTING_CATEGORIES.length;

  // -------------------------------------------------------------------------
  // Sealed state
  // -------------------------------------------------------------------------
  if (votingStatus?.complete) {
    const received = votingStatus.ballotsReceived;
    const totalVoters = votingStatus.totalPlayers;
    return (
      <>
        <ScreenHeader
          eyebrow={copy.eyebrow}
          title={copy.sealed.title}
          lead={copy.sealed.lead}
          badge={<Badge tone="ochre">{copy.counter(totalCategories, totalCategories)}</Badge>}
        />
        <section className={styles.sealedCard} aria-live="polite">
          <p className={styles.sealedEyebrow}>{copy.sealed.eyebrow}</p>
          <h2 className={styles.sealedHeadline}>{copy.sealed.headline(totalCategories)}</h2>
          <p className={styles.sealedBody}>{copy.sealed.body}</p>
          <p className={styles.sealedBadgeRow}>
            <Badge tone="paper">{copy.sealed.badge(received, totalVoters)}</Badge>
          </p>
        </section>
      </>
    );
  }

  // -------------------------------------------------------------------------
  // Loading (events arrive one tick apart)
  // -------------------------------------------------------------------------
  if (!votingOpen) {
    return (
      <>
        {header(copy.counter(1, totalCategories))}
        <div className={cx(ui.loaderCard, styles.loadingCard)} role="status">
          <span className={ui.loaderDots} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>{strings.common.tallying}</span>
        </div>
      </>
    );
  }

  const activeIndex = VOTING_CATEGORIES.indexOf(active);
  const isLocked = submitted.includes(active);
  const meta = copy.meta[active];
  const rules = CATEGORY_RULES[active];
  const rows = buildRows(active, votingOpen, pages, meSeat);
  const pendingChoice = pending[active] ?? null;
  const recordedChoice = choices[active] ?? null;
  const selectedChoice = isLocked ? recordedChoice : pendingChoice;
  const entryLevel = isEntryCategory(active);
  const canSubmit = !busy && !isLocked && pendingChoice !== null;
  const isLastTab = activeIndex === totalCategories - 1;

  const pick = (row: BallotRow) => {
    if (isLocked || busy) return;
    setError(null);
    const choice: BallotChoice =
      row.kind === 'page'
        ? { pageId: row.pageId }
        : { pageId: row.pageId, entryStep: row.entryStep };
    setPending((previous) => ({ ...previous, [active]: choice }));
  };

  const isSelected = (row: BallotRow): boolean => {
    if (!selectedChoice || selectedChoice.pageId !== row.pageId) return false;
    if (row.kind === 'page') return selectedChoice.entryStep === undefined;
    return selectedChoice.entryStep === row.entryStep;
  };

  const switchTab = (category: VoteCategory) => {
    setActive(category);
    setError(null);
  };

  const lock = async () => {
    if (!pendingChoice || isLocked || busy) return;
    setBusy(true);
    setError(null);
    const outcome = await onSubmitVote(active, pendingChoice.pageId, pendingChoice.entryStep);
    setBusy(false);
    if (!outcome.ok) {
      const code = outcome.error.code;
      if (code === 'wrong_phase') return;
      setError(
        code === 'vote_not_allowed'
          ? copy.errors.vote_not_allowed
          : code === 'already_voted'
            ? copy.errors.already_voted
            : copy.errors.default,
      );
      return;
    }
    const status = outcome.status;
    setPending((previous) => {
      const next = { ...previous };
      delete next[active];
      return next;
    });
    const nextCategory = VOTING_CATEGORIES.find((category) => !status.submittedCategories.includes(category));
    if (nextCategory) setActive(nextCategory);
  };

  let hint: string;
  if (isLocked) hint = copy.lockedNote;
  else if (pendingChoice) hint = copy.ineligibleNote;
  else hint = copy.hintChoose[active];

  return (
    <>
      {header(copy.counter(activeIndex + 1, totalCategories))}

      <div className={styles.tabs} role="tablist" aria-label={copy.title}>
        {VOTING_CATEGORIES.map((category, index) => {
          const locked = submitted.includes(category);
          const selected = category === active;
          const label = copy.tabs[category];
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={copy.tabAria(index, label, locked)}
              className={cx(
                styles.tab,
                selected && styles.tabActive,
                locked && !selected && styles.tabLocked,
              )}
              onClick={() => switchTab(category)}
            >
              <span>
                {String(index + 1).padStart(2, '0')} {label}
              </span>
              {locked ? (
                <span className={styles.tabMark} aria-hidden="true">
                  {copy.lockedMark}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <section className={styles.card} role="tabpanel" aria-label={meta.title}>
        <div className={styles.cardHead}>
          <div className={styles.cardHeadText}>
            <h2 className={styles.cardTitle}>{meta.title}</h2>
            <p className={styles.cardDesc}>{meta.description}</p>
          </div>
          <Badge tone="ochre" className={styles.pointsBadge}>
            {copy.points(rules.points)}
          </Badge>
        </div>

        {rows.length === 0 ? (
          <p className={styles.emptyRows}>{copy.categoryEmpty}</p>
        ) : (
          <ul className={styles.rows}>
            {rows.map((row, index) => {
              const letter = letterFor(index);
              const selected = isSelected(row);
              const own = row.own;
              return (
                <li
                  key={row.key}
                  className={cx(
                    styles.row,
                    own && styles.rowOwn,
                    !own && selected && styles.rowSelected,
                    row.kind === 'drawing' && styles.rowDrawing,
                  )}
                >
                  <span className={styles.letter} aria-hidden="true">
                    {letter}
                  </span>

                  {row.kind === 'page' || row.kind === 'interpretation' ? (
                    row.text.trim() ? (
                      <span className={styles.rowText}>{row.text}</span>
                    ) : (
                      <span className={cx(styles.rowText, styles.rowTextMuted)}>
                        {copy.candidate.blankPage}
                      </span>
                    )
                  ) : row.drawing.strokes.length > 0 ? (
                    <DrawingView
                      drawing={row.drawing}
                      label={copy.candidate.anonymousDrawing}
                      grid="none"
                      className={styles.thumb}
                    />
                  ) : (
                    <span className={cx(styles.rowText, styles.rowTextMuted)}>
                      {copy.candidate.blankPage}
                    </span>
                  )}

                  <div className={styles.rowControl}>
                    {own ? (
                      <span className={styles.chipOwn}>Your page</span>
                    ) : selected ? (
                      <span
                        className={styles.chipSelected}
                        role="img"
                        aria-label={copy.selectedAria(letter)}
                      >
                        {copy.selected}
                      </span>
                    ) : isLocked ? null : (
                      <button
                        type="button"
                        className={styles.chooseBtn}
                        onClick={() => pick(row)}
                        aria-label={copy.chooseAria(letter)}
                        aria-pressed={false}
                      >
                        {copy.choose}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {entryLevel ? (
          <Eyebrow tone="muted" className={cx(styles.hiddenNote, styles.hiddenNoteText)}>
            {copy.entryHiddenNote}
          </Eyebrow>
        ) : null}
      </section>

      <div className={styles.foot}>
        {error ? (
          <p className={cx(styles.footHint, styles.footError)} role="alert">
            {error}
          </p>
        ) : (
          <p className={styles.footHint}>{hint}</p>
        )}
        <Button
          variant="primary"
          className={styles.lockBtn}
          disabled={!canSubmit}
          onClick={() => void lock()}
        >
          {busy ? copy.locking : isLastTab ? copy.submitFinal : copy.lockNext}
        </Button>
      </div>

      <span className={ui.srOnly} aria-live="polite">
        {room.progress.ballotsReceived} / {room.progress.totalPlayers}
      </span>
    </>
  );
}
