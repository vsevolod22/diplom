import type { Ref } from 'react';
import { Check } from 'lucide-react';

import { MAX_RELEASE_INPUT_LENGTH, MAX_RELEASE_LINES } from '@/features/release-verification/images';
import { shortImage } from '../../impactDisplay';
import { impactTargetKey, type ImpactTarget } from '../../scanPackageImpactModel';

type Props = {
  id: string;
  demo: boolean;
  images: string;
  imageField: Ref<HTMLTextAreaElement>;
  targetCount: number | undefined;
  history: ReadonlyMap<string, ImpactTarget>;
  error: string | undefined;
  onChange: (images: string) => void;
  clear: () => void;
};

export function ImpactReleaseFields({
  id,
  demo,
  images,
  imageField,
  targetCount,
  history,
  error,
  onChange,
  clear,
}: Props) {
  const errorId = `${id}-error`;
  const knownImages = [...history.values()].filter(({ scanId }) => scanId !== undefined).slice(0, 5);
  const included = new Set(images.split('\n').map((line) => line.trim().replace(/[ \t]+/g, ' ')));

  return (
    <details open={targetCount === undefined} className="scan-package-impact__targets">
      <summary>
        {targetCount !== undefined ? `Образы и платформы: ${targetCount} · Изменить` : 'Образы и платформы'}
      </summary>
      <div className="scan-package-impact__release">
        <label className="sr-only" htmlFor={`${id}-images`}>
          Образы и платформы
        </label>
        <p id={`${id}-format`} className="scan-package-impact__hint">
          По одному образу с digest и платформой на строку. До {MAX_RELEASE_LINES} строк,{' '}
          {MAX_RELEASE_INPUT_LENGTH} символов.
        </p>
        {knownImages.length ? (
          <details className="scan-package-impact__examples">
            <summary>{demo ? 'Добавить из учебного набора' : 'Добавить из истории'}</summary>
            <ul>
              {knownImages.map(({ image, platform }) => {
                const line = impactTargetKey({ image, platform });
                const selected = included.has(line);

                return (
                  <li key={line}>
                    <button
                      type="button"
                      className="py-2 text-left underline underline-offset-4"
                      title={line}
                      disabled={selected}
                      onClick={() => {
                        clear();
                        onChange([images.trimEnd(), line].filter(Boolean).join('\n'));
                      }}
                    >
                      {selected ? <Check size={16} aria-hidden="true" /> : null}
                      <span>
                        {shortImage(image)} · {platform}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        ) : null}
        <textarea
          ref={imageField}
          id={`${id}-images`}
          name="images"
          value={images}
          onChange={(event) => onChange(event.currentTarget.value)}
          rows={3}
          placeholder="registry-1.docker.io/namespace/image@sha256:… linux/amd64"
          required
          // Keep one overflow character so a clipped paste cannot be accepted as a valid batch.
          maxLength={MAX_RELEASE_INPUT_LENGTH + 1}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-format ${errorId}` : `${id}-format`}
        />
        {error ? (
          <p id={errorId} className="scan-package-impact__error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </details>
  );
}
