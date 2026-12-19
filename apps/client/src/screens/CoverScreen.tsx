import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import accordionStory from '../assets/accordion-story.png';
import foldedTitle from '../assets/folded-title.png';
import { Button, Modal, RulesButton, SiteChrome, cx } from '../components/ui';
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
      <div className={styles.cover}>
        <div className={styles.hero}>
          <img
            className={styles.logo}
            src={foldedTitle}
            width={469}
            height={194}
            alt={strings.brand.name}
            draggable={false}
          />
          <p className={styles.tagline}>{copy.tagline}</p>
        </div>

        <div className={styles.stage}>
          <Link to="/create" className={cx(styles.ticket, styles.ticketHost)}>
            <span className={styles.ticketKicker}>{copy.hostKicker}</span>
            <span className={styles.ticketIconTile}>
              <span className={cx(styles.ticketIcon, styles.iconPencilRuler)} aria-hidden="true" />
            </span>
            <span className={styles.ticketCta}>{copy.hostCta}</span>
            <span className={styles.ticketNote}>{copy.hostNote}</span>
          </Link>

          <figure className={styles.accordion}>
            <img
              className={styles.accordionImg}
              src={accordionStory}
              width={588}
              height={289}
              alt={copy.accordionAlt}
              draggable={false}
            />
          </figure>

          <Link to="/join" className={cx(styles.ticket, styles.ticketPlayer)}>
            <span className={styles.ticketKicker}>{copy.playerKicker}</span>
            <span className={styles.ticketIconTile}>
              <span className={cx(styles.ticketIcon, styles.iconUserGroup)} aria-hidden="true" />
            </span>
            <span className={styles.ticketCta}>{copy.playerCta}</span>
            <span className={styles.ticketNote}>{copy.playerNote}</span>
          </Link>
        </div>

        <section className={styles.movesSection} aria-label={copy.movesLabel}>
          <p className={styles.movesLabel}>{copy.movesLabel}</p>
          <ol className={styles.moves}>
            {copy.moves.map((move, index) => (
              <li key={move.no} className={styles.move}>
                <span
                  className={cx(
                    styles.moveIconWrap,
                    index === 0 && styles.toneYellow,
                    index === 1 && styles.toneSalmon,
                    index === 2 && styles.toneMint,
                  )}
                  aria-hidden="true"
                >
                  <span
                    className={cx(
                      styles.moveIcon,
                      index === 0 && styles.iconWrite,
                      index === 1 && styles.iconPass,
                      index === 2 && styles.iconUnfold,
                    )}
                  />
                </span>
                <div className={styles.moveBody}>
                  <div className={styles.moveHead}>
                    <span className={styles.moveNo}>{move.no}</span>
                    <h2 className={styles.moveTitle}>{move.title}</h2>
                  </div>
                  <p className={styles.moveText}>{move.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {closed ? (
        <Modal labelledBy="room-closed-title" onClose={dismissClosed}>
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
