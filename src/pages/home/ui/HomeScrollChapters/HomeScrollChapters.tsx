import { useEffect, useRef, type ReactNode } from 'react';
import './HomeScrollChapters.css';

type HomeScrollChaptersProps = {
  children: ReactNode;
  chapters: number;
  reducedMotion: boolean;
  onChapter: (index: number) => void;
};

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

  useEffect(() => {
    const track = trackRef.current;
    const stage = stageRef.current;
    if (reducedMotion || !track || !stage) return;

    let frame = 0;
    let lastChapter: number | null = null;
    let pinned = false;
    let inset = 0;
    let travel = 0;

    function update() {
      frame = 0;
      if (!track || !stage) return;
      const { top, bottom, height } = track.getBoundingClientRect();
      const view = window.innerHeight;
      if (bottom <= 0 || top >= view) {
        lastChapter = null;
        return;
      }

      // A short viewport cannot hold a sticky stage. In that case it still advances in normal flow.
      const range = pinned && travel > 0 ? travel : height + view * 0.32;
      const distance = (pinned ? inset : view * 0.86) - top;
      const progress = Math.max(0, Math.min(1, distance / range));
      if (meterRef.current) meterRef.current.style.transform = `scaleX(${progress})`;
      const index = Math.min(chapters - 1, Math.floor(progress * chapters));
      if (lastChapter === index) return;

      // Keep a few pixels of overlap both ways so touchpad settling cannot flip a chapter twice.
      if (lastChapter !== null) {
        const boundary = (range / chapters) * Math.max(index, lastChapter);
        if (index > lastChapter ? distance < boundary + 12 : distance > boundary - 12) return;
      }
      lastChapter = index;

      // A scroll callback queued before a manual selection must not undo it.
      if (manualScrollY.current !== null) {
        if (Math.abs(window.scrollY - manualScrollY.current) < 24) return;
        manualScrollY.current = null;
      }

      // Never replace a panel someone is reading or operating with the keyboard.
      const focus = document.activeElement;
      if (
        focus &&
        stage.contains(focus) &&
        (focus.matches(':focus-visible') || focus.closest('[role=tabpanel]'))
      ) {
        return;
      }
      onChapter(index);
    }

    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(update);
    }

    function measure() {
      if (!track || !stage) return;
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
