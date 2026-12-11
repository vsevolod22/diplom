import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { SITE_AGREEMENT_VERSION } from './acceptance';
import './site-agreement.css';

type Props = {
  returnTo: string;
  returnState?: unknown;
};

const title = 'Пользовательское соглашение';

export function SiteAgreementPage({ returnTo, returnState }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${title} — OCI / VISION`;
    heading.current?.focus();
    return () => {
      document.title = previousTitle;
    };
  }, []);

  return (
    <main className="site-agreement" aria-labelledby="site-agreement-title">
      <article className="site-agreement__panel">
        <p className="site-agreement__brand">OCI / VISION</p>
        <h1 id="site-agreement-title" ref={heading} tabIndex={-1}>
          {title}
        </h1>
        <p>
          Условия использования сайта. Создавая аккаунт, вы принимаете эти условия; отдельного
          подтверждения при входе не требуется.
        </p>

        <div className="site-agreement__terms">
          <section>
            <h2>Запуск проверок</h2>
            <p>
              Проверяйте только то, на что у вас есть разрешение: публичные образы Docker Hub и, если функция
              доступна, коммиты публичных репозиториев GitHub. Для реального запуска нужен вход и отдельное
              подтверждение.
            </p>
          </section>
          <section>
            <h2>Отчёты и демо</h2>
            <p>
              Отчёт описывает только выбранный образ или коммит и выполненные проверки. Отсутствие находок не
              гарантирует безопасность. В демо доступны примеры отчётов без реальных запусков.
            </p>
          </section>
          <section>
            <h2>Чат и ИИ-разбор</h2>
            <p>
              Провайдер получает очищенные данные отчёта, а в чате — также вопрос и часть истории. Не вводите
              пароли, ключи и другие секреты. Какие именно данные передаются, указано в условиях запроса.
              История чата хранится на сервере для аккаунта и отчёта без автоматического срока удаления.
            </p>
            <p>
              Соглашение не даёт согласия на передачу данных и платные запросы. Они подтверждаются отдельно.
              Бюджет и учтённые расходы доступны в аккаунте. Суммы — оценки, а не счета.
            </p>
          </section>
          <section>
            <h2>Платные запросы в ModuleAPI</h2>
            <p>
              Тариф и условия хранения и обучения не подтверждены. При ИИ-разборе образа сервер может сделать
              второй запрос только для исправления некорректного JSON. Оба запроса учитываются отдельно. При
              сетевой или HTTP-ошибке отправка автоматически не повторяется.
            </p>
          </section>
          <section>
            <h2>Авторазбор и перевод</h2>
            <p>
              Эти функции включаются отдельно в настройках или в отчёте. Для перевода передаются исходный
              заголовок и описание выбранной уязвимости. Ответы ИИ могут содержать ошибки — сверяйте их с
              исходным отчётом. Изменение условий провайдера требует нового согласия.
            </p>
          </section>
        </div>

        <div className="site-agreement__actions">
          <Link className="site-agreement__action" to={returnTo} replace state={returnState}>
            Вернуться
          </Link>
          <p>Версия {SITE_AGREEMENT_VERSION}</p>
        </div>
      </article>
    </main>
  );
}
