import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import { TIMEOUT_WARNING_SECONDS, type EntryType } from '@exquisite-chain/shared-types';
import foldedTitle from '../assets/folded-title.png';
import { strings } from '../content/strings';
import { stepLabel, stepTypeFor } from '../lib/steps';
import { formatClock, pad2, useNow } from '../lib/useNow';
import { SeatGlyph } from './icons';
import styles from './ui.module.css';

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------
// Chrome: floating paper navigation rail, page frame
// ---------------------------------------------------------------------------

export type MastheadMeta = { kind: 'tagline' } | { kind: 'room'; code: string };

export function Wordmark({ to }: { to?: string }) {
  const image = (
    <img
      src={foldedTitle}
      alt={strings.brand.name}
      className={styles.wordmarkImg}
      draggable={false}
    />
  );
  if (to) {
    return (
      <Link to={to} className={styles.wordmark} aria-label={strings.brand.printMarkLabel}>
        {image}
      </Link>
    );
  }
  return <span className={styles.wordmark}>{image}</span>;
}

export function Masthead({ meta, right }: { meta: MastheadMeta; right?: ReactNode }) {
  return (
    <header className={styles.masthead}>
      <div className={styles.mastheadInner}>
        <div className={styles.mastheadLeft}>
          <Wordmark to="/" />
          {meta.kind === 'tagline' ? (
            <p className={styles.mastheadTagline}>{strings.brand.tagline}</p>
          ) : (
            <p className={styles.mastheadRoom}>
              <span className={styles.mastheadRoomWord}>
                {strings.common.roomWord} {strings.common.roomSeparator}
              </span>
              <span>{meta.code}</span>
            </p>
          )}
        </div>
        {right ? <div className={styles.mastheadRight}>{right}</div> : null}
      </div>
    </header>
  );
}

interface SiteChromeProps {
  meta: MastheadMeta;
  right?: ReactNode;
  index?: number;
  flow?: boolean;
  children: ReactNode;
}

/** Page frame: floating navigation rail, content column, no footer. */
export function SiteChrome({ meta, right, children }: SiteChromeProps) {
  return (
    <div className={styles.shell}>
      <Masthead meta={meta} right={right} />
      <main className={styles.main}>
        <div className={styles.content}>{children}</div>
      </main>
    </div>
  );
}

export function RulesButton() {
  return (
    <Link to="/how-to-play" className={styles.navPill} aria-label={strings.common.rulesAria}>
      <span className={styles.navPillIcon} aria-hidden="true" />
      <span>{strings.common.rules}</span>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Typography primitives
// ---------------------------------------------------------------------------

interface EyebrowProps extends HTMLAttributes<HTMLParagraphElement> {
  tone?: 'accent' | 'leaf' | 'muted';
}

export function Eyebrow({ tone = 'accent', className, children, ...rest }: EyebrowProps) {
  return (
    <p
      className={cx(
        styles.eyebrow,
        tone === 'leaf' && styles.eyebrowLeaf,
        tone === 'muted' && styles.eyebrowMuted,
        className,
      )}
      {...rest}
    >
      {children}
    </p>
  );
}

interface ScreenHeaderProps {
  eyebrow?: string;
  title: string;
  lead?: string;
  badge?: ReactNode;
  titleId?: string;
  className?: string;
}

export function ScreenHeader({ eyebrow, title, lead, badge, titleId, className }: ScreenHeaderProps) {
  return (
    <header className={cx(styles.screenHeader, className)}>
      {eyebrow || badge ? (
        <div className={styles.eyebrowRow}>
          {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : <span />}
          {badge ? <div className={styles.headerBadge}>{badge}</div> : null}
        </div>
      ) : null}
      <h1 id={titleId} className={styles.screenTitle}>
        {title}
      </h1>
      {lead ? <p className={styles.screenLead}>{lead}</p> : null}
    </header>
  );
}

// ---------------------------------------------------------------------------
// Buttons & badges
// ---------------------------------------------------------------------------

type ButtonVariant = 'primary' | 'secondary' | 'cream';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  block?: boolean;
  children: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  block = false,
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        styles.btn,
        variant === 'primary' && styles.btnPrimary,
        variant === 'secondary' && styles.btnSecondary,
        variant === 'cream' && styles.btnCream,
        size === 'sm' && styles.btnSm,
        size === 'md' && styles.btnMd,
        block && styles.btnBlock,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: 'ochre' | 'paper' | 'moss' | 'rust' | 'peach';
}

export function Badge({ tone = 'paper', className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cx(
        styles.badge,
        tone === 'ochre' && styles.badgeOchre,
        tone === 'paper' && styles.badgePaper,
        tone === 'moss' && styles.badgeMoss,
        tone === 'rust' && styles.badgeRust,
        tone === 'peach' && styles.badgePeach,
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Timer, seat insignia, step tracker
// ---------------------------------------------------------------------------

interface TimerBadgeProps {
  deadline: number | null;
  /** Renders a stopped 00:00 badge (used on auto-pass receipts). */
  frozenZero?: boolean;
  warning?: boolean;
  className?: string;
}

export function TimerBadge({ deadline, frozenZero = false, warning = false, className }: TimerBadgeProps) {
  const active = !frozenZero && deadline !== null;
  const now = useNow(250, active);
  if (!frozenZero && deadline === null) return null;
  const remaining = frozenZero || deadline === null ? 0 : Math.max(0, deadline - now);
  const clock = formatClock(remaining);
  const danger = !frozenZero && remaining > 0 && (warning || remaining <= TIMEOUT_WARNING_SECONDS * 1000);
  const showLeft = !frozenZero && remaining > 0;
  return (
    <span
      className={cx(styles.timerBadge, danger && styles.timerBadgeDanger, className)}
      role="timer"
      aria-label={showLeft ? strings.common.minutesLeft(clock) : clock}
    >
      {clock}
      {showLeft ? ' LEFT' : ''}
    </span>
  );
}

export function SeatInsignia({
  seat,
  muted = false,
  size = 'md',
}: {
  seat: number;
  muted?: boolean;
  size?: 'md' | 'sm';
}) {
  const tint = ((seat % 6) + 6) % 6;
  return (
    <span
      className={cx(
        styles.seatInsignia,
        size === 'sm' && styles.seatInsigniaSm,
        muted && styles.seatInsigniaMuted,
        !muted && styles[`seatTint${tint}`],
      )}
      aria-hidden="true"
    >
      <SeatGlyph seat={seat} size={size === 'sm' ? 14 : 18} />
    </span>
  );
}

interface StepTrackerProps {
  totalSteps: number;
  currentStep: number;
  className?: string;
}

export function StepTracker({ totalSteps, currentStep, className }: StepTrackerProps) {
  const steps = Array.from({ length: totalSteps }, (_, step) => step);
  return (
    <ol
      className={cx(styles.stepTracker, className)}
      style={{ gridTemplateColumns: `repeat(${Math.max(totalSteps, 1)}, minmax(0, 1fr))` }}
      aria-label={strings.turn.stepHeader.chain}
    >
      {steps.map((step) => {
        const state = step < currentStep ? 'done' : step === currentStep ? 'active' : 'todo';
        return (
          <li
            key={step}
            className={cx(
              styles.stepItem,
              state === 'done' && styles.stepDone,
              state === 'active' && styles.stepActive,
            )}
            aria-current={state === 'active' ? 'step' : undefined}
          >
            <span className={styles.stepBar} />
            <span className={styles.stepText}>
              {pad2(step + 1)} {stepLabel(stepTypeFor(step))}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function StepProgress({ types }: { types: EntryType[] }) {
  return <span className={styles.srOnly}>{types.join(' → ')}</span>;
}

// ---------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------

interface ModalProps {
  labelledBy: string;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  /** When false the scrim does not dismiss the modal. */
  dismissOnScrim?: boolean;
}

export function Modal({ labelledBy, onClose, children, className, dismissOnScrim = true }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel) {
      const focusable = panel.querySelector<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      (focusable ?? panel).focus({ preventScroll: true });
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && onClose) {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (items.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const activeEl = document.activeElement;
      if (event.shiftKey && (activeEl === first || activeEl === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeEl === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [onClose]);

  return (
    <div
      className={styles.modalScrim}
      onMouseDown={(event) => {
        if (dismissOnScrim && onClose && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={cx(styles.modalPanel, className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Simple confirm modal used by Leave room and Clear canvas
// ---------------------------------------------------------------------------

interface ConfirmModalProps {
  eyebrow?: string;
  title: string;
  body: ReactNode;
  note?: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  eyebrow,
  title,
  body,
  note,
  confirmLabel,
  cancelLabel,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: ConfirmModalProps): JSX.Element {
  const titleId = 'confirm-modal-title';
  return (
    <Modal labelledBy={titleId} onClose={busy ? undefined : onCancel}>
      {eyebrow ? <p className={cx(styles.eyebrow, styles.modalEyebrow)}>{eyebrow}</p> : null}
      <h2 id={titleId} className={styles.modalTitle}>
        {title}
      </h2>
      <p className={styles.modalBody}>{body}</p>
      {note ? <p className={styles.modalNote}>{note}</p> : null}
      {error ? (
        <p className={styles.modalError} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.modalActions}>
        <Button variant="secondary" block onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button variant="primary" block onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
