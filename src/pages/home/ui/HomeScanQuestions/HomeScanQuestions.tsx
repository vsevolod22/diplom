import { useId } from 'react';
import './HomeScanQuestions.css';

export function HomeScanQuestions() {
  const headingId = useId();
  const githubEnabled = import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true';
  const questions = [
    {
      number: '01',
      question: 'Что нужно указать?',
      answer:
        'Войдите в аккаунт и выберите публичный образ Docker Hub для Linux amd64. Укажите тег, например nginx:1.27, или дайджест конкретной сборки. Затем выберите проверки и подтвердите запуск.',
    },
    {
      number: '02',
      question: 'Как поделиться результатами?',
      answer:
        'Откройте готовый отчёт в разделе «Мои проверки» и нажмите «Скачать PDF». Файл можно отправить коллегам.',
    },
    {
      number: '03',
      question: 'Как сравнить две сборки?',
      answer:
        'Проверьте оба образа. В разделе сравнения выберите исходную проверку в поле A, повторную — в поле B. Так вы увидите, какие находки появились, а какие исчезли.',
    },
    {
      number: '04',
      question: githubEnabled ? 'Как выбрать коммит на GitHub?' : 'Можно ли проверить GitHub?',
      answer: githubEnabled
        ? 'Укажите ссылку на публичный репозиторий или введите owner/repo. Мы автоматически выберем последний коммит основной ветки. Для другого коммита вставьте прямую ссылку на него. Ссылки на ветки не поддерживаются.'
        : 'В этой сборке доступны только публичные образы Docker Hub. Проверка коммитов GitHub отключена.',
    },
    {
      number: '05',
      question: 'Нужен ли ИИ для отчёта?',
      answer:
        'Нет. Отчёт доступен без ИИ. Если понадобится объяснение, вы сможете ознакомиться с условиями и разрешить передачу данных внешней модели. Такие запросы расходуют ваш лимит ИИ.',
    },
    {
      number: '06',
      question: 'Проверяются ли работающие контейнеры и серверы?',
      answer:
        'Нет. Проверяются файлы и метаданные выбранного образа или коммита. Запущенный контейнер, хост и сеть остаются вне проверки.',
    },
  ];

  return (
    <section className="home-scan-questions" aria-labelledby={headingId}>
      <h2 className="home-scan-questions__heading" id={headingId}>
        Вопросы о проверке
      </h2>
      {questions.map(({ number, question, answer }) => (
        <details
          className="home-scan-questions__item"
          key={number}
          name={`${headingId}-items`}
          onToggle={({ currentTarget }) => {
            if (!currentTarget.open) {
              return;
            }

            const { top, bottom } = currentTarget.getBoundingClientRect();

            if (top < 0 || bottom > window.innerHeight) {
              currentTarget.scrollIntoView({ block: 'start', behavior: 'instant' });
            }
          }}
        >
          <summary className="home-scan-questions__summary">
            <span className="home-scan-questions__index" aria-hidden="true">
              {number}
            </span>
            <span>{question}</span>
            <span className="home-scan-questions__icon" aria-hidden="true" />
          </summary>
          <p className="home-scan-questions__answer">{answer}</p>
        </details>
      ))}
    </section>
  );
}
