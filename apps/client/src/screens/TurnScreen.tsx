import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  BRUSH_WIDTHS,
  INK_COLORS,
  MAX_STROKES,
  MAX_TOTAL_POINTS,
  TIMEOUT_WARNING_SECONDS,
  drawingPayloadSchema,
  textLimitForStep,
  type AppError,
  type BrushWidth,
  type DrawingPayload,
  type EntryContent,
  type EntryType,
  type InkColor,
  type RoomState,
  type Stroke,
  type TurnAssignment,
  type TurnReceipt,
} from '@exquisite-chain/shared-types';
import { DrawingCanvas, DrawingView } from '../components/drawing';
import { FoldMark } from '../components/icons';
import {
  Badge,
  Button,
  ConfirmModal,
  Eyebrow,
  MarginNote,
  StepTracker,
  TimerBadge,
  cx,
} from '../components/ui';
import ui from '../components/ui.module.css';
import { strings } from '../content/strings';
import { getBrushPrefs, setBrushColor, setBrushWidth } from '../lib/brushPrefs';
import { countDrawingPoints } from '../lib/drawing';
import { stepTypeFor } from '../lib/steps';
import { remainingSeconds } from '../lib/useNow';
import { useMediaQuery } from '../lib/useMediaQuery';
import type { TurnView } from '../room/roomState';
import type { SubmitEntryOutcome } from '../room/useRoomSession';
import styles from './TurnScreen.module.css';

type SubmitHandler = (content: EntryContent) => Promise<AppError | null>;

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

interface TurnScreenProps {
  room: RoomState;
  turnView: TurnView;
  now: number;
  submitEntry: (pageId: string, content: EntryContent) => Promise<SubmitEntryOutcome>;
}

function stepCopy(type: EntryType): { title: string; lead: string } {
  if (type === 'sentence') return { title: strings.turn.write.title, lead: strings.turn.write.lead };
  if (type === 'drawing') return { title: strings.turn.draw.title, lead: strings.turn.draw.lead };
  return { title: strings.turn.interpret.title, lead: strings.turn.interpret.lead };
}

function headerFor(type: EntryType): string {
  return type === 'sentence' ? strings.turn.stepHeader.sentence : strings.turn.stepHeader.chain;
}

function warningText(type: EntryType): string {
  if (type === 'sentence') return strings.turn.warning.sentence;
  if (type === 'drawing') return strings.turn.warning.drawing;
  return strings.turn.warning.interpretation;
}

export function TurnScreen({ room, turnView, now, submitEntry }: TurnScreenProps): JSX.Element {
  const totalSteps = room.totalSteps;

  const handleSubmit = useCallback<SubmitHandler>(
    async (content) => {
      if (turnView.kind !== 'task') return null;
      const outcome = await submitEntry(turnView.assignment.pageId, content);
      if (outcome.ok) return null;
      const code = outcome.error.code;
      // The deadline or another transition beat this submit; the receipt/next assignment events take over.
      if (code === 'wrong_phase' || code === 'already_submitted') return null;
      return outcome.error;
    },
    [submitEntry, turnView],
  );

  if (turnView.kind === 'receipt') {
    const receipt = turnView.receipt;
    const manual = !receipt.autoPassed;
    const copy = manual ? strings.receipt.manual : strings.receipt.auto;
    const timer = receipt.autoPassed ? (
      <TimerBadge deadline={null} frozenZero />
    ) : receipt.stepIndex === room.stepIndex ? (
      <TimerBadge deadline={room.deadline} />
    ) : null;
    const submittedCount =
      receipt.stepIndex === room.stepIndex
        ? Math.max(receipt.submittedCount, room.progress.submittedCount)
        : receipt.submittedCount;
    return (
      <TurnFrame
        eyebrow={headerFor(receipt.stepType)}
        title={copy.title}
        lead={copy.lead}
        timer={timer}
        tracker={
          totalSteps > 0 ? (
            <StepTracker totalSteps={totalSteps} currentStep={receipt.stepIndex} className={styles.tracker} />
          ) : null
        }
      >
        <ReceiptCard receipt={receipt} submittedCount={submittedCount} totalSteps={totalSteps || receipt.totalPlayers} />
      </TurnFrame>
    );
  }

  if (turnView.kind === 'task') {
    const assignment = turnView.assignment;
    const copy = stepCopy(assignment.stepType);
    const remaining = remainingSeconds(room.deadline, now);
    const showWarning =
      room.deadline !== null && remaining > 0 && remaining <= TIMEOUT_WARNING_SECONDS;
    return (
      <TurnFrame
        eyebrow={headerFor(assignment.stepType)}
        title={copy.title}
        lead={copy.lead}
        timer={<TimerBadge deadline={room.deadline} />}
        warning={
          showWarning ? (
            <div className={styles.warning} role="status">
              <p className={styles.warningEyebrow}>{strings.turn.warning.eyebrow(remaining)}</p>
              <p className={styles.warningBody}>{warningText(assignment.stepType)}</p>
            </div>
          ) : null
        }
        tracker={
          totalSteps > 0 ? (
            <StepTracker totalSteps={totalSteps} currentStep={assignment.stepIndex} className={styles.tracker} />
          ) : null
        }
      >
        {assignment.stepType === 'sentence' ? (
          <WriteStep
            key={`${assignment.pageId}:${assignment.stepIndex}:write`}
            assignment={assignment}
            totalSteps={totalSteps}
            onSubmit={handleSubmit}
          />
        ) : null}
        {assignment.stepType === 'drawing' ? (
          <DrawStep
            key={`${assignment.pageId}:${assignment.stepIndex}:draw`}
            assignment={assignment}
            totalSteps={totalSteps}
            onSubmit={handleSubmit}
          />
        ) : null}
        {assignment.stepType === 'interpretation' ? (
          <InterpretStep
            key={`${assignment.pageId}:${assignment.stepIndex}:interpret`}
            assignment={assignment}
            onSubmit={handleSubmit}
          />
        ) : null}
      </TurnFrame>
    );
  }

  // Waiting for the next assignment (brief gap between steps or reconnect replay).
  const waitingType = stepTypeFor(room.stepIndex);
  const waitingCopy = stepCopy(waitingType);
  return (
    <TurnFrame
      eyebrow={headerFor(waitingType)}
      title={waitingCopy.title}
      lead={waitingCopy.lead}
      timer={<TimerBadge deadline={room.deadline} />}
      tracker={
        totalSteps > 0 ? (
          <StepTracker totalSteps={totalSteps} currentStep={room.stepIndex} className={styles.tracker} />
        ) : null
      }
    >
      <div className={ui.loaderCard} role="status">
        <span className={ui.loaderDots} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>{strings.common.preparingNext}</span>
      </div>
    </TurnFrame>
  );
}

interface TurnFrameProps {
  eyebrow: string;
  title: string;
  lead: string;
  timer?: React.ReactNode;
  warning?: React.ReactNode;
  tracker?: React.ReactNode;
  children: React.ReactNode;
}

function TurnFrame({ eyebrow, title, lead, timer, warning, tracker, children }: TurnFrameProps): JSX.Element {
  return (
    <div className={styles.turn}>
      <header className={styles.header}>
        <div className={styles.topRow}>
          <Eyebrow>{eyebrow}</Eyebrow>
          {timer ? <div className={styles.timerSlot}>{timer}</div> : null}
        </div>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.lead}>{lead}</p>
        {warning}
        {tracker}
      </header>
      <div className={styles.body}>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

interface StepProps {
  assignment: TurnAssignment;
  onSubmit: SubmitHandler;
}

function WriteStep({ assignment, totalSteps, onSubmit }: StepProps & { totalSteps: number }): JSX.Element {
  const copy = strings.turn.write;
  const limit = textLimitForStep('sentence');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    const trimmed = text.trim();
    if (!trimmed) {
      setError(copy.errorEmpty);
      return;
    }
    if (trimmed.length > limit) {
      setError(copy.errorTooLong);
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await onSubmit(trimmed);
    setBusy(false);
    if (failure) {
      setError(
        failure.code === 'invalid_content'
          ? trimmed.length > limit
            ? copy.errorTooLong
            : copy.errorEmpty
          : copy.errorGeneric,
      );
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div className={cx(ui.split, styles.writeGrid)}>
      <div className={styles.mainCol}>
        <section className={cx(ui.card, styles.writeCard)}>
          <label className={cx(ui.fieldLabelMono, styles.fieldLabel)} htmlFor="write-input">
            {copy.fieldLabel}
          </label>
          <div className={cx(styles.paperField, error && styles.paperFieldError)}>
            <textarea
              id="write-input"
              className={cx(styles.handInput, styles.writeInput)}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                if (error) setError(null);
              }}
              onKeyDown={onKeyDown}
              placeholder={copy.placeholder}
              maxLength={limit}
              rows={5}
              autoFocus
              spellCheck
              aria-invalid={Boolean(error)}
              aria-describedby="write-helper write-error"
            />
          </div>
          <div className={styles.fieldFoot}>
            <p id="write-helper" className={ui.helperText}>
              {copy.helper}
            </p>
            <p className={styles.counter}>{copy.characters(text.length)}</p>
          </div>
          {error ? (
            <p id="write-error" className={cx(ui.errorText, styles.stepError)} role="alert">
              {error}
            </p>
          ) : null}
        </section>
        <div className={styles.submitRow}>
          <Button variant="primary" className={styles.passBtn} onClick={() => void submit()} disabled={busy}>
            {busy ? strings.turn.passing : strings.turn.pass}
          </Button>
        </div>
      </div>
      <MarginNote
        eyebrow={copy.marginTurn(assignment.stepIndex + 1, totalSteps)}
        title={copy.marginTitle}
        body={copy.marginBody}
        note={copy.marginNote}
        className={styles.marginCard}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Draw
// ---------------------------------------------------------------------------

function previousTextOf(assignment: TurnAssignment, fallback: string): string {
  const previous = assignment.previousEntry;
  if (!previous) return fallback;
  if (typeof previous.content === 'string') {
    return previous.content.trim() ? previous.content : fallback;
  }
  return fallback;
}

function previousDrawingOf(assignment: TurnAssignment): DrawingPayload {
  const previous = assignment.previousEntry;
  if (previous && typeof previous.content !== 'string') return previous.content;
  return { strokes: [] };
}

function DrawStep({ assignment, totalSteps, onSubmit }: StepProps & { totalSteps: number }): JSX.Element {
  const copy = strings.turn.draw;
  const common = strings.common;
  const isPhone = useMediaQuery('(max-width: 600px)');
  const [width, setWidth] = useState<BrushWidth>(() => getBrushPrefs().width);
  const [color, setColor] = useState<InkColor>(() => getBrushPrefs().color);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [redoStack, setRedoStack] = useState<Stroke[]>([]);
  const [menu, setMenu] = useState<'brush' | 'ink' | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(event.target as Node)) setMenu(null);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menu]);

  const previousText = previousTextOf(assignment, strings.turn.draw.previousFallback);

  const pickWidth = (next: BrushWidth) => {
    setBrushWidth(next);
    setWidth(next);
    setMenu(null);
  };

  const pickColor = (next: InkColor) => {
    setBrushColor(next);
    setColor(next);
    setMenu(null);
  };

  const addStroke = (stroke: Stroke) => {
    if (strokes.length >= MAX_STROKES) {
      setError(copy.errorTooBig);
      return;
    }
    setStrokes((prev) => [...prev, stroke]);
    setRedoStack([]);
    if (error) setError(null);
  };

  const undo = () => {
    const last = strokes[strokes.length - 1];
    if (!last) return;
    setStrokes((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);
    if (error) setError(null);
  };

  const redo = () => {
    const restored = redoStack[redoStack.length - 1];
    if (!restored) return;
    setRedoStack((prev) => prev.slice(0, -1));
    setStrokes((prev) => [...prev, restored]);
  };

  const clear = () => {
    setStrokes([]);
    setRedoStack([]);
    setConfirmClear(false);
    setError(null);
  };

  const submit = async () => {
    if (busy) return;
    if (strokes.length === 0) {
      setError(copy.errorEmpty);
      return;
    }
    const payload: DrawingPayload = { strokes };
    if (
      strokes.length > MAX_STROKES ||
      countDrawingPoints(strokes) > MAX_TOTAL_POINTS ||
      !drawingPayloadSchema.safeParse(payload).success
    ) {
      setError(copy.errorTooBig);
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await onSubmit(payload);
    setBusy(false);
    if (failure) {
      setError(failure.code === 'invalid_content' ? (strokes.length === 0 ? copy.errorEmpty : copy.errorTooBig) : copy.errorGeneric);
    }
  };

  return (
    <>
      <div className={cx(ui.split, styles.drawGrid)}>
        <div className={styles.mainCol}>
          <div className={styles.phoneOnly}>
            <div className={styles.phoneNote}>
              <p className={styles.phoneNoteEyebrow}>{copy.previousLabel}</p>
              <p className={styles.phoneNoteText}>{previousText}</p>
            </div>
          </div>

          <div className={cx(styles.canvasWrap, error && styles.canvasWrapError)}>
            <DrawingCanvas
              strokes={strokes}
              onStroke={addStroke}
              width={width}
              color={color}
              disabled={busy}
              label={copy.canvasLabel}
            />
          </div>

          <div className={styles.toolbar} ref={toolbarRef}>
            <div className={styles.menuWrap}>
              <Button
                variant="secondary"
                size="sm"
                className={cx(styles.toolBtn, menu === 'brush' && styles.toolBtnOpen)}
                onClick={() => setMenu(menu === 'brush' ? null : 'brush')}
                aria-haspopup="dialog"
                aria-expanded={menu === 'brush'}
              >
                {isPhone ? copy.brushButtonPhone : copy.brushButton(width)}
              </Button>
              {menu === 'brush' ? (
                <div className={styles.popover} role="dialog" aria-label={copy.brushTitle}>
                  <p className={styles.popEyebrow}>{copy.brushTitle}</p>
                  <p className={styles.popTitle}>{copy.brushHeading}</p>
                  <div className={styles.popList}>
                    {BRUSH_WIDTHS.map((option) => {
                      const active = option === width;
                      return (
                        <button
                          key={option}
                          type="button"
                          className={cx(styles.popRow, active && styles.popRowActive)}
                          aria-pressed={active}
                          aria-label={copy.brushAria(option)}
                          onClick={() => pickWidth(option)}
                        >
                          <span className={styles.brushPreview} aria-hidden="true">
                            <svg width="120" height="20" viewBox="0 0 120 20">
                              <line
                                x1="4"
                                y1="10"
                                x2="116"
                                y2="10"
                                stroke="currentColor"
                                strokeWidth={option}
                                strokeLinecap="round"
                              />
                            </svg>
                          </span>
                          <span className={styles.popRowLabel}>
                            {active ? `${common.checkMark} ` : ''}
                            {copy.sizeLabel(option)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            <div className={styles.menuWrap}>
              <Button
                variant="secondary"
                size="sm"
                className={cx(styles.toolBtn, menu === 'ink' && styles.toolBtnOpen)}
                onClick={() => setMenu(menu === 'ink' ? null : 'ink')}
                aria-haspopup="dialog"
                aria-expanded={menu === 'ink'}
              >
                {isPhone ? copy.inkButtonPhone : copy.inkButton(copy.colorDisplay[color] ?? color)}
              </Button>
              {menu === 'ink' ? (
                <div className={styles.popover} role="dialog" aria-label={copy.inkTitle}>
                  <p className={styles.popEyebrow}>{copy.inkTitle}</p>
                  <div className={cx(styles.popList, styles.inkList)}>
                    {INK_COLORS.map((option) => {
                      const active = option === color;
                      return (
                        <button
                          key={option}
                          type="button"
                          className={cx(styles.popRow, styles.inkRow, active && styles.popRowActive)}
                          aria-pressed={active}
                          aria-label={copy.inkAria(copy.colorMenu[option] ?? option)}
                          onClick={() => pickColor(option)}
                        >
                          <span
                            className={styles.inkSwatch}
                            style={{ background: `var(--ink-${option})` }}
                            aria-hidden="true"
                          />
                          <span className={styles.inkName}>{copy.colorMenu[option] ?? option}</span>
                          {active ? <span className={styles.inkInUse}>{copy.inkInUse}</span> : null}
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
              className={styles.toolBtn}
              onClick={undo}
              disabled={strokes.length === 0 || busy}
              aria-label={copy.undoAria}
            >
              {isPhone ? copy.undoShort : copy.undo}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className={styles.toolBtn}
              onClick={redo}
              disabled={redoStack.length === 0 || busy}
              aria-label={copy.redoAria}
            >
              {isPhone ? copy.redoShort : copy.redo}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className={styles.toolBtn}
              onClick={() => setConfirmClear(true)}
              disabled={strokes.length === 0 || busy}
            >
              {isPhone ? copy.clearShort : copy.clear}
            </Button>
          </div>

          {error ? (
            <p className={cx(ui.errorText, styles.stepError)} role="alert">
              {error}
            </p>
          ) : null}

          <div className={styles.drawFooter}>
            <p className={styles.statusLine}>
              {copy.status(width, copy.colorDisplay[color] ?? color)}
            </p>
            <Button variant="primary" className={styles.passBtn} onClick={() => void submit()} disabled={busy}>
              {busy ? strings.turn.passing : strings.turn.pass}
            </Button>
          </div>
        </div>

        <MarginNote
          eyebrow={copy.previousLabel}
          title={previousText}
          body={copy.foldedNote}
          note={copy.handNote}
          className={cx(styles.marginCard, styles.drawMargin)}
        />
      </div>

      {confirmClear ? (
        <ConfirmModal
          eyebrow={strings.common.dialogEyebrow}
          title={copy.clearTitle}
          body={copy.clearBody}
          confirmLabel={copy.clearConfirm}
          cancelLabel={copy.clearKeep}
          onConfirm={clear}
          onCancel={() => setConfirmClear(false)}
        />
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Interpret
// ---------------------------------------------------------------------------

function InterpretStep({ assignment, onSubmit }: StepProps): JSX.Element {
  const copy = strings.turn.interpret;
  const limit = textLimitForStep('interpretation');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drawing = previousDrawingOf(assignment);
  const isBlank = drawing.strokes.length === 0;

  const submit = async () => {
    if (busy) return;
    const trimmed = text.trim();
    if (!trimmed) {
      setError(copy.errorEmpty);
      return;
    }
    if (trimmed.length > limit) {
      setError(copy.errorTooLong);
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await onSubmit(trimmed);
    setBusy(false);
    if (failure) {
      setError(
        failure.code === 'invalid_content'
          ? trimmed.length > limit
            ? copy.errorTooLong
            : copy.errorEmpty
          : copy.errorGeneric,
      );
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div className={styles.interpretGrid}>
      <div className={styles.interpretLeft}>
        <p className={styles.visibleLabel}>{copy.previousLabel}</p>
        <div className={styles.visibleFrame}>
          <DrawingView drawing={drawing} label={copy.drawingAlt} grid="full" />
          {isBlank ? <p className={styles.blankDrawing}>{copy.blankDrawing}</p> : null}
        </div>
      </div>

      <div className={styles.interpretRight}>
        <section className={cx(ui.card, styles.interpretCard)}>
          <label className={cx(ui.fieldLabelMono, styles.fieldLabel)} htmlFor="interpret-input">
            {copy.fieldLabel}
          </label>
          <div className={cx(styles.paperField, error && styles.paperFieldError)}>
            <textarea
              id="interpret-input"
              className={cx(styles.handInput, styles.interpretInput)}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                if (error) setError(null);
              }}
              onKeyDown={onKeyDown}
              placeholder={copy.placeholder}
              maxLength={limit}
              rows={4}
              autoFocus
              aria-invalid={Boolean(error)}
              aria-describedby="interpret-helper interpret-error"
            />
          </div>
          <div className={styles.fieldFoot}>
            <p id="interpret-helper" className={ui.helperText}>
              {copy.helper}
            </p>
            <p className={styles.counter}>{copy.characters(text.length)}</p>
          </div>
          {error ? (
            <p id="interpret-error" className={cx(ui.errorText, styles.stepError)} role="alert">
              {error}
            </p>
          ) : null}
        </section>
        <div className={styles.submitRow}>
          <Button variant="primary" className={styles.passBtn} onClick={() => void submit()} disabled={busy}>
            {busy ? strings.turn.passing : strings.turn.pass}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Receipt
// ---------------------------------------------------------------------------

function ReceiptCard({
  receipt,
  submittedCount,
  totalSteps,
}: {
  receipt: TurnReceipt;
  submittedCount: number;
  totalSteps: number;
}): JSX.Element {
  const manual = !receipt.autoPassed;
  const copyManual = strings.receipt.manual;
  const copyAuto = strings.receipt.auto;
  const turnNo = receipt.stepIndex + 1;
  const headline = manual ? copyManual.headline[receipt.stepType] : copyAuto.headline;
  const body = manual ? copyManual.body : copyAuto.body[receipt.stepType];
  const footer = manual ? copyManual.footer(submittedCount, receipt.totalPlayers) : copyAuto.footer;
  const eyebrow = manual ? copyManual.eyebrow(turnNo, totalSteps) : copyAuto.eyebrow(turnNo, totalSteps);
  const badge = manual ? copyManual.badge : copyAuto.badge;

  return (
    <section className={styles.receiptCard} aria-live="polite">
      <p className={styles.receiptEyebrow}>{eyebrow}</p>
      <div className={styles.receiptHeadRow}>
        <span className={styles.receiptTile} aria-hidden="true">
          <FoldMark size={24} />
        </span>
        <h2 className={styles.receiptHeadline}>{headline}</h2>
      </div>
      <p className={styles.receiptBody}>{body}</p>
      <hr className={styles.receiptRule} />
      <div className={styles.receiptFooter}>
        <p className={styles.receiptCount}>{footer}</p>
        <Badge tone="paper">{badge}</Badge>
      </div>
    </section>
  );
}
