import { ArrowUpRight, GitCommitHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import './HomeGitHub.css';

export function HomeGitHub() {
  return (
    <section className="home-github home__container" aria-labelledby="github-title">
      <div>
        <p className="home__section-kicker">GITHUB</p>
        <h2 id="github-title">Проверка до сборки</h2>
        <p className="home-github__lead">
          Вставьте ссылку на коммит публичного репозитория GitHub. Мы проверим
          JavaScript-зависимости на известные уязвимости, поищем ключи и токены в файлах
          и покажем, где в Dockerfile или Compose заданы лишние права.
        </p>
        <Link className="home__button home__button--outline" to="/scans/github">
          Проверить коммит <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      </div>
      <figure className="home-github__example">
        <figcaption>
          <GitCommitHorizontal aria-hidden="true" size={22} />
          Пример · compose.yaml
        </figcaption>
        <pre><code>{'services:\n  web:\n    image: nginx:alpine\n'}<mark>{'    privileged: true'}</mark></code></pre>
        <p>
          <strong>Строка 4 · Лишние права</strong>
          Контейнер получит доступ к устройствам хоста. Если nginx просто раздаёт
          файлы, эту строку можно убрать.
        </p>
      </figure>
    </section>
  );
}
