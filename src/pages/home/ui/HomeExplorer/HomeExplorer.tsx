import * as Tabs from '@radix-ui/react-tabs';
import { useCallback, useRef, useState } from 'react';
import { HomeLayerModel } from '../HomeLayerModel/HomeLayerModel';
import { HomeScrollChapters } from '../HomeScrollChapters/HomeScrollChapters';

const exploreTabs = [
  {
    value: 'image',
    label: 'Образ',
    number: '01',
    title: 'Из чего состоит образ?',
    description:
      'В базовом слое уже есть файлы и библиотеки. При сборке к ним добавляются зависимости и код приложения.',
    caption: 'Схема: слои образа',
  },
  {
    value: 'secrets',
    label: 'Секреты',
    number: '02',
    title: 'Как ключ попадает в образ?',
    description:
      'Секрет попадает в образ, если он оказался в контексте сборки или в инструкции Dockerfile и был записан в слой. Например, COPY . . скопирует .env с паролем от базы данных, если файл не исключён через .dockerignore. Удаление файла позже не убирает его из уже собранного слоя.',
    caption: 'Схема: возможный секрет',
  },
  {
    value: 'coverage',
    label: 'Покрытие',
    number: '03',
    title: 'Все проверки завершились?',
    description:
      'У каждого сканера свой статус. Если база уязвимостей недоступна, поиск секретов всё равно может завершиться.',
    caption: 'Схема: пробелы проверки',
  },
] as const;

export function HomeExplorer({ reducedMotion }: { reducedMotion: boolean }) {
  const [scene, setScene] = useState({ chapter: 0, direction: 'forward' });
  const manualSelection = useRef(false);
  const current = exploreTabs[scene.chapter] ?? exploreTabs[0];
  const selectChapter = useCallback((chapter: number) => {
    setScene((previous) =>
      previous.chapter === chapter
        ? previous
        : {
            chapter,
            direction: chapter > previous.chapter ? 'forward' : 'backward',
          },
    );
  }, []);
  const advance = useCallback(
    (chapter: number) => {
      if (!manualSelection.current) {
        selectChapter(chapter);
      }
    },
    [selectChapter],
  );

  return (
    <HomeScrollChapters chapters={exploreTabs.length} reducedMotion={reducedMotion} onChapter={advance}>
      <Tabs.Root
        className="home__explore-tabs"
        data-chapter-direction={scene.direction}
        value={current.value}
        onValueChange={(value) => {
          const next = exploreTabs.findIndex((tab) => tab.value === value);

          if (next !== -1) {
            manualSelection.current = true;
            selectChapter(next);
          }
        }}
        activationMode="automatic"
      >
        <Tabs.List
          className="home__explore-list"
          aria-label="Ракурсы исследования образа"
          data-chapter={scene.chapter}
        >
          {exploreTabs.map((tab) => (
            <Tabs.Trigger className="home__explore-trigger" key={tab.value} value={tab.value}>
              <span aria-hidden="true">{tab.number} / </span>
              {tab.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <div className="home__explore-stage">
          <div className="home__explore-panels">
            {exploreTabs.map((tab) => (
              <Tabs.Content
                className="home__explore-panel"
                key={tab.value}
                value={tab.value}
                forceMount
                inert={tab.value !== current.value}
                aria-hidden={tab.value !== current.value || undefined}
                aria-describedby="home-explore-caption"
              >
                <div className="home__explore-copy">
                  <h3>{tab.title}</h3>
                  <p>{tab.description}</p>
                </div>
              </Tabs.Content>
            ))}
          </div>
          <div className="home__explore-art">
            <div className="home__explore-art-top" aria-hidden="true">
              <span>OCI / РАЗРЕЗ ОБРАЗА</span>
              <span>✳ {current.number}</span>
            </div>
            <HomeLayerModel mode={current.value} reducedMotion={reducedMotion} />
            <p className="home__explore-caption" id="home-explore-caption">
              {current.caption}
            </p>
          </div>
        </div>
      </Tabs.Root>
    </HomeScrollChapters>
  );
}
