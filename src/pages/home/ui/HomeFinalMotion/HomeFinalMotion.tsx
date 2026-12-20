import { motion, useScroll, useTransform } from 'motion/react';
import type { RefObject } from 'react';
import { HomeLensBeam } from '../HomeHoverEffects/HomeHoverEffects';
import './HomeFinalMotion.css';

type SceneProps<T extends HTMLElement> = {
  reducedMotion: boolean;
  target: RefObject<T | null>;
};

function ReportExposure({ target }: Pick<SceneProps<HTMLOListElement>, 'target'>) {
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.74', 'end 0.48'] });
  const transform = useTransform(scrollYProgress, [0, 1], ['translateY(0%)', 'translateY(100%)']);

  return (
    <div className="home__report-exposure-window">
      <motion.div className="home__report-exposure-track" style={{ transform }}>
        <div className="home__report-exposure">
          <svg viewBox="0 0 14 18" fill="none" stroke="currentColor" focusable="false">
            <path d="M5 1H1v16h4M9 1h4v16H9" />
          </svg>
        </div>
      </motion.div>
    </div>
  );
}

export function HomeReportTrace({ reducedMotion, target }: SceneProps<HTMLOListElement>) {
  return (
    <div className="home__report-trace" aria-hidden="true">
      {!reducedMotion && <ReportExposure target={target} />}
    </div>
  );
}

const lensHousing = (
  <svg className="home__lens-housing" viewBox="0 0 400 400" fill="none" focusable="false">
    <g stroke="currentColor" strokeOpacity=".4">
      <path d="M102 102l30-26m166 26 30-26m-30 222 30-26" />
      <path d="M132 76a139 139 0 0 1 196 196" />
      <path d="M144 79a129 129 0 0 1 180 182" strokeDasharray="3 6" />
      <path d="M127 76h10m-5-5v10M323 76h10m-5-5v10M323 272h10m-5-5v10" />
    </g>
    <g stroke="currentColor" strokeOpacity=".76">
      <path d="M61 200a139 139 0 0 1 139-139m0 278A139 139 0 0 0 339 200" strokeWidth="2" />
      <path d="M208 61a139 139 0 0 1 131 131M61 208a139 139 0 0 0 131 131" />
      <circle cx="200" cy="200" r="127" strokeOpacity=".5" />
      <path d="M200 48v24m0 256v24M48 200h24m256 0h24M98 98l10 10m184 184 10 10" />
      <path d="M36 192v16m328-16v16M192 36h16m-16 328h16" strokeOpacity=".65" />
      <path d="M200 82v11m0 214v11M82 200h11m214 0h11" strokeOpacity=".65" />
      <path d="M180 200h11m18 0h11m-20-20v11m0 18v11" />
      <rect x="197" y="197" width="6" height="6" />
    </g>
  </svg>
);

const irisBladeAngles = [0, 72, 144, 216, 288];
const lensAperture = (
  <svg className="home__lens-aperture" viewBox="0 0 400 400" fill="none" focusable="false">
    {irisBladeAngles.map((angle) => (
      <g key={angle} transform={`rotate(${angle} 200 200)`} stroke="currentColor">
        <path
          className="home__lens-blade"
          d="M201 108a92 92 0 0 1 71 35l-21 43q-10-32-46-36l-27-39z"
          strokeOpacity=".76"
          strokeWidth="1.5"
        />
        <path d="M196 115q40-1 66 28l-5 11" strokeOpacity=".43" />
      </g>
    ))}
    <g stroke="currentColor" strokeWidth="2" strokeOpacity=".9">
      <path d="M189 100h22m-11-7v7M189 300h22m-11 0v7" />
    </g>
  </svg>
);

function ScrollAperture({ target }: Pick<SceneProps<HTMLElement>, 'target'>) {
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.96', 'start 0.62'] });
  const transform = useTransform(
    scrollYProgress,
    [0, 1],
    ['rotate(-30deg) scale(1.24)', 'rotate(0deg) scale(1)'],
  );

  return (
    <motion.div className="home__lens-aperture-track" style={{ transform }}>
      {lensAperture}
    </motion.div>
  );
}

export function HomeOutroLens({ reducedMotion, target }: SceneProps<HTMLElement>) {
  return (
    <div className="home__outro-sun home__outro-lens" aria-hidden="true">
      {lensHousing}
      {reducedMotion ? (
        lensAperture
      ) : (
        <>
          <ScrollAperture target={target} />
          <HomeLensBeam />
          <span className="home__lens-hit-area" />
        </>
      )}
    </div>
  );
}
