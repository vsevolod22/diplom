import './HomeSignalStrip.css';

export function HomeSignalStrip() {
  return (
    <div className="home-signal-strip">
      <div className="home-signal-strip__inner">
        <p className="home-signal-strip__statement" lang="ru">
          Тег может указывать на другую сборку. Дайджест фиксирует ту, что проверили.
        </p>
        <div className="home-signal-strip__rail" aria-hidden="true" dir="ltr">
          <span className="home-signal-strip__tag">тег</span>
          <span className="home-signal-strip__track">
            <span className="home-signal-strip__pulse" />
          </span>
          <span className="home-signal-strip__digest">дайджест</span>
        </div>
      </div>
    </div>
  );
}
