import { ChevronLeft, ChevronRight } from 'lucide-react';
import { animate } from 'motion/react';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { HomeScrollChapters } from '../HomeScrollChapters/HomeScrollChapters';

import './HomeNextSteps.css';

const STEPS = [
  {
    key: 'fix',
    title: 'Проверьте совпадение',
    description:
      'Откройте раздел «Возможные ключи и пароли» и проверьте, есть ли найденный ключ или пароль в вашей сборке. Самого значения в отчёте нет.',
    art: (
      <svg viewBox="0 0 240 100" aria-hidden="true" focusable="false">
        <g fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M23 21H185V52H23Z" strokeDasharray="4 4" opacity=".55" />
          <path d="M42 36H56M66 36H148" opacity=".55" />
          <path d="M23 58H216V89H23Z" />
          <path d="M42 73H56M49 66V80M66 73H176M200 21V46M194 40L200 46L206 40" />
        </g>
      </svg>
    ),
  },
  {
    key: 'build',
    title: 'Отзовите ключ и пересоберите образ',
    description:
      'Если совпадение подтвердилось, отзовите ключ или смените пароль. Уберите его из сборки, пересоберите образ и присвойте новый тег.',
    art: (
      <svg viewBox="0 0 240 100" aria-hidden="true" focusable="false">
        <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
          <path d="M31 33L105 9L204 32L130 56Z" fill="currentColor" fillOpacity=".17" />
          <path d="M31 33V47L130 70L204 46V32M130 56V70M31 58L130 81L204 57M31 70L130 93L204 69" />
          <path d="M105 9V33L130 56M105 33L204 32" opacity=".5" />
          <path d="M20 50H8M14 44V56M231 36H219M225 30V42" />
        </g>
      </svg>
    ),
  },
  {
    key: 'verify',
    title: 'Проверьте новую сборку',
    description:
      'Убедитесь, что у новой сборки другой дайджест и поиск секретов выполнен. Сравните находки с прежними.',
    art: (
      <svg viewBox="0 0 240 100" aria-hidden="true" focusable="false">
        <g fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M24 15H99V73H24Z" strokeDasharray="4 4" opacity=".65" />
          <path d="M141 26H216V84H141Z" />
          <path d="M38 33H84M38 47H72M38 61H84M156 44H201M156 58H184M156 72H201" />
          <path d="M105 49H132M126 43L132 49L126 55" />
          <path d="M16 25V7H34M206 92H224V74" opacity=".65" />
        </g>
      </svg>
    ),
  },
];

const LAST_STEP = STEPS.length - 1;

function getSnapPoints(rail: HTMLDivElement) {
  const limit = rail.scrollWidth - rail.clientWidth;
  const cards = rail.querySelectorAll<HTMLLIElement>('.home__runbook-card');

  // The first and middle frames snap to the start; the last snaps flush to the end.
  return Array.from(cards, (card, index) => (index === LAST_STEP ? limit : card.offsetLeft));
}

function readRailPosition(rail: HTMLDivElement) {
  const points = getSnapPoints(rail);
  const left = rail.scrollLeft;
  const current = points.reduce(
    (closest, point, index) => (Math.abs(left - point) < Math.abs(left - points[closest]) ? index : closest),
    0,
  );

  return { points, current };
}

type StepDestination = (current: number) => number;

const previousStep: StepDestination = (current) => current - 1;
const nextStep: StepDestination = (current) => current + 1;
const keyboardDestinations = new Map<string, StepDestination>([
  ['ArrowLeft', previousStep],
  ['ArrowRight', nextStep],
  ['Home', () => 0],
  ['End', () => LAST_STEP],
]);

function useStepRail(reducedMotion: boolean) {
  const railRef = useRef<HTMLDivElement>(null);
  const autoScroll = useRef<{ stop: () => void } | null>(null);
  const [activeStep, setActiveStep] = useState(0);

  const stopAutoScroll = useCallback(() => {
    if (!autoScroll.current) {
      return;
    }

    autoScroll.current.stop();
    autoScroll.current = null;
    railRef.current?.removeAttribute('data-chapter-transition');
  }, []);

  useEffect(() => stopAutoScroll, [stopAutoScroll]);

  const syncStep = useCallback((rail: HTMLDivElement) => {
    setActiveStep(readRailPosition(rail).current);
  }, []);

  useEffect(() => {
    const rail = railRef.current;

    if (!rail) {
      return;
    }

    const sync = () => syncStep(rail);
    sync();

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(sync);
    observer.observe(rail);

    return () => observer.disconnect();
  }, [syncStep]);

  useEffect(() => {
    const rail = railRef.current;

    if (reducedMotion && rail) {
      // Interrupt both the chapter transition and a manual smooth scroll in flight.
      stopAutoScroll();
      rail.scrollTo?.({ left: rail.scrollLeft, behavior: 'instant' });
    }
  }, [reducedMotion, stopAutoScroll]);

  const goToChapter = useCallback(
    (step: number) => {
      const rail = railRef.current;

      if (!rail) {
        return;
      }

      const left = getSnapPoints(rail)[step];

      if (left === undefined) {
        return;
      }

      const from = rail.scrollLeft;

      if (Math.abs(from - left) < 1) {
        stopAutoScroll();

        return;
      }

      // Retarget from the visible offset; native smooth scrolling otherwise queues up behind vertical input.
      autoScroll.current?.stop();
      rail.setAttribute('data-chapter-transition', '');
      autoScroll.current = animate(from, left, {
        duration: 0.32,
        ease: [0.22, 0.68, 0.25, 1],
        onUpdate: (offset) => rail.scrollTo({ left: offset, behavior: 'instant' }),
        onComplete: () => {
          autoScroll.current = null;
          rail.removeAttribute('data-chapter-transition');
        },
      });
    },
    [stopAutoScroll],
  );

  function navigate(destination: StepDestination) {
    const rail = railRef.current;

    if (!rail) {
      return;
    }

    stopAutoScroll();
    const { points, current } = readRailPosition(rail);
    const left = points[destination(current)];

    if (left !== undefined && Math.abs(rail.scrollLeft - left) >= 1) {
      rail.scrollTo({ left });
    }
  }

  function handleRailKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.target !== event.currentTarget ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }

    const destination = keyboardDestinations.get(event.key);

    if (destination) {
      navigate(destination);
      event.preventDefault();
    }
  }

  return { railRef, activeStep, stopAutoScroll, goToChapter, navigate, handleRailKeyDown, syncStep };
}

export function HomeNextSteps({ reducedMotion }: { reducedMotion: boolean }) {
  const id = useId();
  const titleId = `${id}-runbook-title`;
  const railId = `${id}-runbook-rail`;
  const { railRef, activeStep, stopAutoScroll, goToChapter, navigate, handleRailKeyDown, syncStep } =
    useStepRail(reducedMotion);

  return (
    <section className="home__runbook home__container" aria-labelledby={titleId}>
      <HomeScrollChapters chapters={STEPS.length} reducedMotion={reducedMotion} onChapter={goToChapter}>
        <div className="home__runbook-header">
          <h2 className="home__runbook-title" id={titleId}>
            После проверки
          </h2>
          <div className="home__runbook-controls">
            <p className="home__runbook-count" role="status">
              <span className="home__runbook-sr-only">
                Шаг {activeStep + 1} из {STEPS.length}
              </span>
              <span aria-hidden="true">
                <strong>0{activeStep + 1}</strong> / 0{STEPS.length}
              </span>
            </p>
            <button
              className="home__runbook-arrow"
              type="button"
              aria-label="Предыдущий шаг"
              aria-controls={railId}
              aria-disabled={activeStep === 0}
              onClick={() => navigate(previousStep)}
            >
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <button
              className="home__runbook-arrow"
              type="button"
              aria-label="Следующий шаг"
              aria-controls={railId}
              aria-disabled={activeStep === LAST_STEP}
              onClick={() => navigate(nextStep)}
            >
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          className="home__runbook-rail"
          id={railId}
          role="region"
          aria-label="Шаги после проверки"
          tabIndex={0}
          data-reduced-motion={reducedMotion}
          ref={railRef}
          onKeyDown={handleRailKeyDown}
          onPointerDown={stopAutoScroll}
          onWheel={(event) => {
            if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
              stopAutoScroll();
            }
          }}
          onScroll={({ currentTarget }) => syncStep(currentTarget)}
        >
          <ol className="home__runbook-list" role="list">
            {STEPS.map(({ key, title, description, art }, index) => (
              <li className={`home__runbook-card home__runbook-card--${key}`} key={key}>
                <div className="home__runbook-copy">
                  <span className="home__runbook-frame-number" aria-hidden="true">
                    0{index + 1}
                  </span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
                <div className="home__runbook-art">{art}</div>
              </li>
            ))}
          </ol>
        </div>
      </HomeScrollChapters>
    </section>
  );
}
