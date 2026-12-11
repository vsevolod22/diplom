import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="route-message" aria-labelledby="not-found-title">
      <h1 id="not-found-title">Страница не найдена</h1>
      <nav aria-label="Разделы сайта">
        <Link to="/">На главную</Link>
        <Link to="/scans">Мои проверки</Link>
        <Link to="/demo/scans">Демо</Link>
      </nav>
    </main>
  );
}
