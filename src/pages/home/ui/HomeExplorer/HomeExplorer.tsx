import * as Tabs from '@radix-ui/react-tabs';
import { useCallback, useState } from 'react';
import { HomeLayerModel } from '../HomeLayerModel/HomeLayerModel';
import { HomeScrollChapters } from '../HomeScrollChapters/HomeScrollChapters';

const exploreTabs = [
  {
    value: 'image',
    label: 'Образ',
    number: '01',
    title: 'Какой образ проверили?',
    description: (
      <>
        Сверьте название, дайджест и платформу с вашей сборкой. Если в отчёте есть только тег,
        например <code>alpine:latest</code>, точное совпадение подтвердить нельзя.
      </>
    ),
    caption: 'Схема: слои образа',
  },
  {
    value: 'secrets',
    label: 'Секреты',
    number: '02',
    title: 'Совпадение — ещё не утечка.',
    description: (
      <>
        В примере для <code>alpine:latest</code> поиск нашёл одно совпадение. Значение скрыто.
        Проверьте, есть ли этот ключ или пароль в вашей сборке.
      </>
    ),
    caption: 'Схема: возможный секрет',
  },
  {
    value: 'coverage',
    label: 'Покрытие',
    number: '03',
    title: 'Какие данные отсутствуют?',
    description:
      'В примере завершился только поиск секретов. Список пакетов и данные об уязвимостях недоступны. Чтобы получить их, повторите проверку.',
    caption: 'Схема: пробелы проверки',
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
