import { Button, Eyebrow, cx } from '../components/ui';
import ui from '../components/ui.module.css';
import { strings } from '../content/strings';
import styles from './HowToPlay.module.css';

interface HowToPlayContentProps {
  onBack: () => void;
  headingLevel?: 'h1' | 'h2';
  titleId?: string;
  /** Stacks the steps and fine print into one column even on wide panels. */
  compact?: boolean;
}

export function HowToPlayContent({
  onBack,
  headingLevel = 'h1',
  titleId,
  compact = false,
}: HowToPlayContentProps): JSX.Element {
  const copy = strings.howTo;
  const Heading = headingLevel;

  return (
    <div className={styles.wrap}>
      <header className={styles.header}>
        <Eyebrow>{copy.eyebrow}</Eyebrow>
        <Heading id={titleId} className={styles.title}>
          {copy.title}
        </Heading>
        <p className={styles.lead}>{copy.lead}</p>
      </header>

      <div className={cx(styles.grid, compact && styles.gridCompact)}>
        <ol className={styles.steps}>
          {copy.steps.map((step) => (
            <li key={step.no} className={styles.step}>
              <span className={styles.stepNo} aria-hidden="true">
                {step.no}
              </span>
              <div className={styles.stepBody}>
                <h3 className={styles.stepTitle}>{step.title}</h3>
                <p className={styles.stepText}>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>

        <aside className={cx(ui.marginNote, styles.finePrint)}>
          <Eyebrow tone="leaf" className={styles.fineEyebrow}>
            {copy.finePrintEyebrow}
          </Eyebrow>
          <h3 className={styles.fineTitle}>{copy.playersTitle}</h3>
          <p className={styles.fineText}>{copy.playersBody}</p>
          <hr className={styles.fineRule} />
          <h3 className={styles.fineTitle}>{copy.scoringTitle}</h3>
          <p className={styles.fineText}>{copy.scoringBody}</p>
        </aside>
      </div>

      <div className={styles.backRow}>
        <Button variant="secondary" onClick={onBack} className={styles.backButton}>
          {copy.back}
        </Button>
      </div>
    </div>
  );
}
