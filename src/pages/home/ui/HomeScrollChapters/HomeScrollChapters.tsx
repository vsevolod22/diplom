import { useEffect, useRef, type ReactNode } from 'react';
import './HomeScrollChapters.css';

type HomeScrollChaptersProps = {
  children: ReactNode;
  chapters: number;
  reducedMotion: boolean;
  onChapter: (index: number) => void;
};

function readChapterPosition(track: HTMLDivElement, pinned: boolean, inset: number, travel: number) {
  const { top, bottom, height } = track.getBoundingClientRect();
  const view = window.innerHeight;

  if (top >= view) {
    return;
  }

  // A short viewport cannot hold a sticky stage. In that case it still advances in normal flow.
  const range = pinned && travel > 0 ? travel : height + view * 0.32;
  const distance = (pinned ? inset : view * 0.86) - top;
  const passed = bottom <= 0;
  const progress = passed ? 1 : Math.max(0, Math.min(1, distance / range));

  return { range, distance, passed, progress };
}

function hasChapterFocus(stage: HTMLDivElement) {
  const focus = document.activeElement;

  return (
    focus !== null &&
    stage.contains(focus) &&
    (focus.matches(':focus-visible') || focus.closest('[role=tabpanel]') !== null)
  );
}

export function HomeScrollChapters({
  children,
  chapters,
  reducedMotion,
  onChapter,
}: HomeScrollChaptersProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const manualScrollY = useRef<number | null>(null);
  const meterRef = useRef<HTMLSpanElement>(null);
  const furthest = useRef({ chapter: 0, progress: 0 });

  useEffect(() => {
    const track = trackRef.current;
    const stage = stageRef.current;

    if (reducedMotion || !track || !stage) {
      return;
    }

    let frame = 0;
    let previousScrollY = window.scrollY;
    let pinned = false;
    let inset = 0;
    let travel = 0;

    function update() {
      frame = 0;
      const scrollY = window.scrollY;
      const scrollingDown = scrollY > previousScrollY;
      previousScrollY = scrollY;

      if (!scrollingDown || !track || !stage) {
        return;
      }

      const seen = furthest.current;

      if (seen.progress === 1 && seen.chapter === chapters - 1) {
        return;
      }

      const position = readChapterPosition(track, pinned, inset, travel);

      if (!position) {
        return;
      }

      const { range, distance, passed, progress } = position;

      if (progress > seen.progress) {
        seen.progress = progress;

        if (meterRef.current) {
          meterRef.current.style.transform = `scaleX(${progress})`;
        }
      }

      // A fast scroll past the scene consumes the pass without switching an offscreen panel.
      if (passed) {
        seen.chapter = chapters - 1;

        return;
      }

      const index = Math.min(chapters - 1, Math.floor(((distance - 12) / range) * chapters));

      if (index <= seen.chapter) {
        return;
      }

      seen.chapter = index;

      // A scroll callback queued before a manual selection must not undo it.
      if (manualScrollY.current !== null) {
        if (Math.abs(scrollY - manualScrollY.current) < 24) {
          return;
        }

        manualScrollY.current = null;
      }

      // Never replace a panel someone is reading or operating with the keyboard.
      if (hasChapterFocus(stage)) {
        return;
      }

      onChapter(index);
    }

    function schedule() {
      if (!frame) {
        frame = window.requestAnimationFrame(update);
      }
    }

    function measure() {
      if (!track || !stage) {
        return;
      }

      inset = Number.parseFloat(getComputedStyle(stage).insetBlockStart) || 0;
      const stageHeight = stage.offsetHeight;
      pinned = stageHeight + inset + 12 <= window.innerHeight;
      track.toggleAttribute('data-chapters-pinned', pinned);
      travel = track.clientHeight - stageHeight;
      schedule();
    }

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(stage);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure);
    measure();

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', measure);
      window.cancelAnimationFrame(frame);
      track.removeAttribute('data-chapters-pinned');
    };
  }, [chapters, reducedMotion, onChapter]);

  return (
    <div className="home__chapter-track" ref={trackRef}>
      <div
        className="home__chapter-stage"
        ref={stageRef}
        onPointerDownCapture={() => {
          manualScrollY.current = window.scrollY;
        }}
      >
        {children}
        <div className="home__chapter-meter" aria-hidden="true">
          <span ref={meterRef} />
        </div>
      </div>
    </div>
  );
}
