import { motion, useScroll, useTransform } from 'motion/react';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { Marquee } from '../Marquee/Marquee';
import './HomeTicker.css';

const entryThreshold = 0.5;

function TickerLine({ phrases }: { phrases: string[] }) {
  return (
    <span className="home__ticker-line">
      {phrases.map((phrase) => (
        <span className="home__ticker-phrase" key={phrase}>
          {phrase} <span className="home__ticker-divider">✳</span>
        </span>
      ))}
    </span>
  );
}

const originalLine = (
  <TickerLine
    phrases={[
      'ПУБЛИЧНЫЙ ОБРАЗ',
      'DOCKER HUB',
      'LINUX / AMD64',
      'ТЕГ ИЛИ ДАЙДЖЕСТ',
    ]}
  />
);

function TickerWindow({ children, playPass }: { children: ReactNode; playPass?: boolean }) {
  return (
    <Marquee playPass={playPass}>
      <div className="home__ticker-window">{children}</div>
    </Marquee>
  );
}

function ScrollRibbon({
  target,
  passStarted,
}: {
  target: RefObject<HTMLDivElement | null>;
  passStarted: RefObject<boolean>;
}) {
  // Track the untransformed band, not the tilted ribbon or its moving text.
  const { scrollYProgress } = useScroll({ target, offset: ['start end', 'end end'] });
  const y = useTransform(scrollYProgress, [0, 1], ['0%', '-50%']);
  const [playPass, setPlayPass] = useState(false);

  useEffect(() => {
    const band = target.current;
    if (!band || passStarted.current || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry || entry.intersectionRatio < entryThreshold || passStarted.current) return;
        passStarted.current = true;
        observer.disconnect();
        setPlayPass(true);
      },
      { threshold: entryThreshold },
    );
    observer.observe(band);
    return () => observer.disconnect();
  }, [target, passStarted]);

  return (
    <TickerWindow playPass={playPass}>
      <motion.div className="home__ticker-swap" style={{ y }}>
        {originalLine}
        <TickerLine
          phrases={[
            'СОСТАВ ОБРАЗА',
            'УЯЗВИМОСТИ ПАКЕТОВ',
            'ПОИСК СЕКРЕТОВ',
            'СРАВНЕНИЕ ОТЧЁТОВ',
          ]}
        />
      </motion.div>
    </TickerWindow>
  );
}

export function HomeTicker({ reducedMotion }: { reducedMotion: boolean }) {
  const bandRef = useRef<HTMLDivElement>(null);
  // Keep the pass spent if reduced motion unmounts the animated ribbon mid-pass.
  const passStarted = useRef(false);

  return (
    <div className="home__ticker-band" ref={bandRef}>
      <div className="home__ticker" aria-hidden="true">
        {reducedMotion ? (
          <TickerWindow>{originalLine}</TickerWindow>
        ) : (
          <ScrollRibbon target={bandRef} passStarted={passStarted} />
        )}
      </div>
    </div>
  );
}
