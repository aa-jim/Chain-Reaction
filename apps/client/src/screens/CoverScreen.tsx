import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import coverPlate from '../assets/cover-plate.png';
import { Button, Modal, RulesButton, SiteChrome, Eyebrow, cx } from '../components/ui';
import ui from '../components/ui.module.css';
import { strings } from '../content/strings';
import styles from './CoverScreen.module.css';

interface ClosedNotice {
  roomClosed?: 'expired' | 'ended';
}

export function CoverScreen(): JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const notice = (location.state as ClosedNotice | null)?.roomClosed ?? null;
  const [closed, setClosed] = useState<'expired' | 'ended' | null>(notice);

  useEffect(() => {
    setClosed(notice);
  }, [notice]);

  const dismissClosed = () => {
    setClosed(null);
    navigate('/', { replace: true, state: null });
  };

  const copy = strings.cover;
  const closedTitle = closed === 'expired' ? strings.roomClosed.expiredTitle : strings.roomClosed.endedTitle;
  const closedBody = closed === 'expired' ? strings.roomClosed.expiredBody : strings.roomClosed.endedBody;

  return (
    <SiteChrome meta={{ kind: 'tagline' }} right={<RulesButton />} index={strings.screens.cover}>
      <div className={styles.hero}>
        <div className={styles.heroCopy}>
          <div className={styles.kickerRow}>
            <span className={styles.volBadge}>{copy.volBadge}</span>
            <span className={styles.kicker}>{copy.kicker}</span>
          </div>
          <h1 className={styles.title}>{strings.brand.name}</h1>
          <p className={styles.tagline}>{copy.tagline}</p>
          <p className={styles.lead}>{copy.body}</p>
          <div className={styles.actions}>
            <Link to="/create" className={cx(ui.btn, ui.btnPrimary, ui.btnMd, styles.cta)}>
              {copy.create}
            </Link>
            <Link to="/join" className={cx(ui.btn, ui.btnSecondary, ui.btnMd, styles.cta)}>
              {copy.join}
            </Link>
          </div>
          <p className={styles.note}>{copy.note}</p>
        </div>
        <figure className={styles.plate}>
          <img
            className={styles.plateImage}
            src={coverPlate}
            width={578}
            height={558}
            alt={copy.plateAlt}
          />
        </figure>
      </div>

      <ol className={styles.moves} aria-label={copy.movesLabel}>
        {copy.moves.map((move) => (
          <li key={move.no} className={styles.move}>
            <span className={styles.moveNo}>{move.no}</span>
            <div>
              <h2 className={styles.moveTitle}>{move.title}</h2>
              <p className={styles.moveText}>{move.text}</p>
            </div>
          </li>
        ))}
      </ol>

      {closed ? (
        <Modal labelledBy="room-closed-title" onClose={dismissClosed}>
          <Eyebrow>{strings.common.roomWord}</Eyebrow>
          <h2 id="room-closed-title" className={ui.modalTitle}>
            {closedTitle}
          </h2>
          <p className={ui.modalBody}>{closedBody}</p>
          <div className={ui.modalActions}>
            <Button variant="primary" block onClick={dismissClosed}>
              {strings.roomClosed.back}
            </Button>
          </div>
        </Modal>
      ) : null}
    </SiteChrome>
  );
}
