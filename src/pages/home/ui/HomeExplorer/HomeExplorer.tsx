import * as Tabs from '@radix-ui/react-tabs';
import { useCallback, useState } from 'react';
import { HomeLayerModel } from '../HomeLayerModel/HomeLayerModel';
import { HomeScrollChapters } from '../HomeScrollChapters/HomeScrollChapters';

const exploreTabs = [
  {
    value: 'image',
    label: 'Образ',
    number: '01',
    title: 'Тег на входе. Дайджест в отчёте.',
    description: (
      <>Вы выбираете тег Docker Hub, например <code>alpine:3.21</code>. В отчёте остаются дайджест и платформа той сборки, которую проверили.</>
    ),
    caption: 'Слои образа · схема',
  },
  {
    value: 'secrets',
    label: 'Секреты',
    number: '02',
    title: 'Совпадение — не утечка.',
    description: (
      <>В демо <code>alpine:latest</code> поиск секретов дал одно совпадение. Значение скрыто; отчёт не утверждает, что ключ действующий.</>
    ),
    caption: 'Совпадение · схема',
  },
  {
    value: 'coverage',
    label: 'Покрытие',
    number: '03',
    title: 'Сбой — не «чисто».',
    description: 'В том же демо поиск секретов выполнен. Проверки уязвимостей и состава пакетов не дали результата — поэтому отчёт частичный.',
    caption: 'Покрытие · схема',
  },
] as const;

export function HomeExplorer({ reducedMotion }: { reducedMotion: boolean }) {
  const [scene, setScene] = useState({ chapter: 0, direction: 'forward' });
  const current = exploreTabs[scene.chapter] ?? exploreTabs[0];
  const selectChapter = useCallback((chapter: number) => {
    setScene((previous) => previous.chapter === chapter ? previous : {
      chapter,
      direction: chapter > previous.chapter ? 'forward' : 'backward',
    });
  }, []);

  return (
    <HomeScrollChapters chapters={exploreTabs.length} reducedMotion={reducedMotion} onChapter={selectChapter}>
      <Tabs.Root
        className="home__explore-tabs"
        data-chapter-direction={scene.direction}
        value={current.value}
        onValueChange={(value) => {
          const next = exploreTabs.findIndex((tab) => tab.value === value);
          if (next !== -1) selectChapter(next);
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
            <p className="home__explore-caption" id="home-explore-caption">{current.caption}</p>
          </div>
        </div>
      </Tabs.Root>
    </HomeScrollChapters>
  );
}
