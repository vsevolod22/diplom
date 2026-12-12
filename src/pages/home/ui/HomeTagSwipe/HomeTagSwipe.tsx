import { motion, useScroll, useTransform } from 'motion/react';
import { useId, useRef, type RefObject } from 'react';

import './HomeTagSwipe.css';

const specimens = [
  { time: '01 / Сначала', build: 'Сборка A', digest: 'sha256:3b7e…a1c9' },
  { time: '02 / Потом', build: 'Сборка B', digest: 'sha256:e8d2…74bf' },
];

function TagStamp() {
  return <code className="home__tag-stamp">:stable</code>;
}

function TagShuttle({ target }: { target: RefObject<HTMLElement | null> }) {
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.82', 'end 0.58'] });
  const transform = useTransform(scrollYProgress, [0, 1], ['translateX(0%)', 'translateX(100%)']);

  return (
    <motion.div className="home__tag-shuttle" style={{ transform }} aria-hidden="true">
      <TagStamp />
    </motion.div>
  );
}

export function HomeTagSwipe({ reducedMotion }: { reducedMotion: boolean }) {
  const headingId = useId();
  const target = useRef<HTMLElement>(null);

  return (
    <section className="home__tag-swipe home__container" aria-labelledby={headingId}>
      <div className="home__tag-copy">
        <h2 id={headingId}>
          <span>Один тег.</span> <span>Две сборки.</span>
        </h2>
        <p>
          После обновления под тегом <code>:stable</code> может оказаться другой образ.
          Чтобы проверить ту же сборку ещё раз, укажите её дайджест из отчёта.
        </p>
      </div>

      <figure className="home__tag-ledger" ref={target}>
        <figcaption className="home__tag-caption">Пример: как меняется дайджест</figcaption>
        <div className="home__tag-diagram">
          <div className="home__tag-rail" aria-hidden="true" />
          {!reducedMotion && <TagShuttle target={target} />}
          <ol className="home__tag-plates" role="list">
            {specimens.map(({ time, build, digest }) => (
              <li key={build} className="home__tag-plate">
                <div className="home__tag-dock">{reducedMotion ? <TagStamp /> : null}</div>
                <div className="home__tag-specimen">
                  <span>{time}</span>
                  <strong>{build}</strong>
                  <code>{digest}</code>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </figure>
    </section>
  );
}
