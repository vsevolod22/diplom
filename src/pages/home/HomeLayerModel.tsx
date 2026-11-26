import { useId, type ReactNode } from 'react';
import './HomeLayerModel.css';

type HomeLayerModelProps = {
  mode: 'image' | 'secrets' | 'coverage';
  reducedMotion: boolean;
};

// One oblique projection for every plate; the vertical edges below are drawn in screen space.
const plateProjection = 'matrix(1 -.278 .92 .52 75 90)';

function Plate({
  kind,
  faceId,
  stippleId,
  children,
}: {
  kind: 'base' | 'runtime' | 'app';
  faceId: string;
  stippleId: string;
  children: ReactNode;
}) {
  return (
    <g className={`layer-model__plate layer-model__plate--${kind}`}>
      <path
        className="layer-model__bevel"
        d="M82.4 94.2 157.8 136.8 177 139.2 375 84.2v9L177 148.2l-19.2-2.4-75.4-42.6Z"
      />
      <path className="layer-model__crease" d="m86 101 73 41 18 2.5 194-54M177 139.2v9m-19.2-11.4v9" />
      <g transform={plateProjection}>
        <use href={`#${faceId}`} className="layer-model__face" />
        <use href={`#${faceId}`} fill={`url(#${stippleId})`} />
        <path className="layer-model__etch" d="M6 12v74l7 8h192l5-5V15l-8-9H13Z" />
        {children}
      </g>
    </g>
  );
}

export function HomeLayerModel({ mode, reducedMotion }: HomeLayerModelProps) {
  const scope = useId();
  const face = `${scope}-face`;
  const stipple = `${scope}-stipple`;
  const grid = `${scope}-grid`;
  const gap = `${scope}-gap`;
  const hatch = `${scope}-hatch`;
  const survey = `${scope}-survey`;

  return (
    <div
      className="home__explore-diagram layer-model"
      aria-hidden="true"
      data-mode={mode}
      data-reduced-motion={reducedMotion}
    >
      <svg className="layer-model__drawing" viewBox="0 0 480 270" focusable="false">
        <defs>
          <path id={face} d="M8 0h197l11 11v81l-8 8H10L0 90V8Z" />
          <path id={gap} d="M152 60h64v32l-8 8h-56l-9-9V69Z" />
          <pattern id={stipple} width="6" height="6" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.85" fill="#f2eef6" opacity=".2" />
          </pattern>
          <pattern id={grid} width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M24 0H0v24" fill="none" stroke="#a8a0b1" strokeWidth=".65" opacity=".16" />
            <path d="M0 0h3M0 0v3" stroke="#a8a0b1" strokeWidth=".9" opacity=".42" />
          </pattern>
          <pattern
            id={hatch}
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <path d="M0 0v7" className="layer-model__hatch" />
          </pattern>
          <mask id={survey} x="0" y="0" width="216" height="100" maskUnits="userSpaceOnUse">
            <rect width="216" height="100" fill="white" />
            <use href={`#${gap}`} className="layer-model__survey-cut" fill="black" />
          </mask>
        </defs>

        <rect x="12" y="10" width="456" height="250" fill={`url(#${grid})`} />
        <g className="layer-model__registration">
          <path d="M12 33V10h23m410 0h23v23m0 204v23h-23m-410 0H12v-23" />
          <path d="M23 135h14m-7-7v14m417-7h14m-7-7v14M240 10v8m0 234v8" />
          <path d="M64 45h-9v180h9m-9-165h4m-4 30h4m-4 30h4m-4 30h4m-4 30h4m-4 30h4" />
          <path className="layer-model__datum" d="M84 65v149m94-53v92m197-153v106M112 249h258" />
          <path d="M112 245v8m28-6v4m28-4v4m28-6v8m28-6v4m28-4v4m28-6v8m28-6v4m28-4v4m34-6v8" />
        </g>

        <Plate kind="base" faceId={face} stippleId={stipple}>
          <path
            className="layer-model__etch"
            d="M15 78 35 58h49l21-19h41l18-17h35M20 88l19-20h50l20-19h41l18-17h31M40 88l9-9h50l20-19h42l18-17h20M64 88h49l20-18h39l19-17h8M123 88l9-8h48l19-17"
          />
          <path className="layer-model__trace" d="M21 46h43l14-14h36m-48 53h48l14-12h34m23-9h14v18h-18" />
          <g className="layer-model__nodes">
            <circle cx="21" cy="46" r="3" />
            <circle cx="114" cy="32" r="3" />
            <circle cx="162" cy="73" r="3" />
            <circle cx="181" cy="82" r="3" />
          </g>
        </Plate>

        <Plate kind="runtime" faceId={face} stippleId={stipple}>
          <path
            className="layer-model__etch"
            d="M17 28h37l16 15h34l14-14h37M17 72h44l13-13h25l16 17h13m61-16h12m-38-17V31h32m-23 45v9h27M33 33v9m11-9v9m11-9v9M82 64v9m9-9v9m9-9v9"
          />
          <path
            className="layer-model__trace"
            d="M22 51h81l16 8h9m61-7h16m-85 29h-12l-13 7H73m67-45v-8m13 8v-8m14 8v-8m15 8v-8m-42 41v8m13-8v8m14-8v8m15-8v8"
          />
          <path className="layer-model__chip" d="M133 43h51l5 5v23l-5 5h-51l-5-5V48Z" />
          <path className="layer-model__etch" d="M138 54h38m-38 6h25m-25 6h33" />
          <g className="layer-model__nodes">
            <circle cx="22" cy="51" r="3" />
            <circle cx="73" cy="88" r="3" />
            <circle cx="205" cy="52" r="3" />
          </g>
          <g className="layer-model__candidate">
            <path d="M135 49h48v21h-48Z" className="layer-model__candidate-field" />
            <path d="M137 58h9m4 0h8m4 0h8m4 0h7m-35 6h27" />
            <path d="M140 38h-17v13m57-13h14v13m0 17v13h-14m-40 0h-17V68" />
          </g>
        </Plate>

        <Plate kind="app" faceId={face} stippleId={stipple}>
          <g mask={`url(#${survey})`}>
            <g className="layer-model__contours">
              <path d="M13 64c4-9 4-19 14-25 11-6 25-3 35-13 8-8 21-15 40-13 17 1 24 11 36 16s28 5 32 15c5 12-14 16-24 21-14 7-15 18-30 23-16 5-33-3-52-1-15 2-25 5-37 0-10-4-18-13-14-23Z" />
              <path d="M25 64c5-10 8-17 18-19 13-3 21-5 29-13 7-7 21-13 34-11 15 2 21 12 33 16 10 3 22 5 21 11-1 6-11 8-22 13-14 6-16 17-30 20-12 3-26-4-44-1-13 2-25 4-33-2-5-4-9-8-6-14Z" />
              <path d="M39 62c5-6 11-6 22-9 15-4 18-17 31-22 10-3 19-1 26 5 9 8 22 8 23 13 0 6-11 6-22 14-7 5-9 11-18 11-12 0-22-5-37-1-10 3-19 3-23-1-3-2-4-6-2-10Z" />
              <path d="M60 63c1-3 12-4 18-8 9-7 8-15 19-17 7-1 12 2 17 6 5 4 12 4 11 8s-9 4-15 8-8 9-15 8c-10-1-16-5-25-2-5 2-11 0-10-3Z" />
              <path d="M89 54c5-3 6-9 12-9 4 0 7 5 10 7 4 2-4 5-8 6-6 3-16 0-14-4Z" />
            </g>
            <path
              className="layer-model__trace"
              d="M50 77h26l27-22h18l21-16h13l16-15h27m-48 47h23l13-12h16m-29 12v11h16m-12-48h21m-16 7h16"
            />
            <g className="layer-model__nodes">
              <circle cx="50" cy="77" r="3" />
              <circle cx="142" cy="39" r="3" />
              <circle cx="198" cy="24" r="3" />
              <circle cx="202" cy="59" r="3" />
              <circle cx="189" cy="82" r="3" />
            </g>
            <circle className="layer-model__pivot" cx="103" cy="55" r="4" />
          </g>
          <g className="layer-model__missing">
            <use href={`#${gap}`} className="layer-model__gap-field" />
            <use href={`#${gap}`} fill={`url(#${hatch})`} />
            <use href={`#${gap}`} className="layer-model__gap-edge" />
            <path className="layer-model__gap-edge" d="M174 81h14m-7-7v14" />
          </g>
        </Plate>

        <g className="layer-model__notes layer-model__notes--image">
          <path d="M376 102h14l13-9h55m-82 49h14l13-9h55m-82 49h14l13-9h55" />
          <circle cx="376" cy="102" r="2" />
          <circle cx="376" cy="142" r="2" />
          <circle cx="376" cy="182" r="2" />
          <text x="458" y="87">
            APP
          </text>
          <text x="458" y="127">
            RUNTIME
          </text>
          <text x="458" y="167">
            BASE
          </text>
        </g>
        <g className="layer-model__notes layer-model__notes--secrets">
          <path d="M329 149h43l30 31h56" />
          <circle cx="329" cy="149" r="3" />
          <text x="458" y="200">
            Кандидат
          </text>
        </g>
        <g className="layer-model__notes layer-model__notes--coverage">
          <path d="M359 78h24l23-23h52" />
          <text x="458" y="48">
            Пробел
          </text>
        </g>
      </svg>
    </div>
  );
}
