import { useId } from 'react';
import './HomeScanQuestions.css';

const questions = [
  {
    number: '01',
    question: 'Какие образы можно проверить?',
    answer:
      'Подходят публичные образы Docker Hub для Linux amd64. Приватные образы, запущенные контейнеры и серверы не проверяются.',
  },
  {
    number: '02',
    question: 'Можно ли проверить образ без ИИ?',
    answer: 'Да. ИИ-разбор отчёта необязателен. Данные отправляются внешней модели только с вашего согласия.',
  },
];

export function HomeScanQuestions() {
  const headingId = useId();

  return (
    <section className="home-scan-questions" aria-labelledby={headingId}>
      <h3 className="home-scan-questions__heading" id={headingId}>
        Вопросы о проверке
      </h3>
      {questions.map(({ number, question, answer }) => (
        <details className="home-scan-questions__item" key={number} name={`${headingId}-items`}>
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
