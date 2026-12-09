import './HomeSignalStrip.css';

export function HomeSignalStrip() {
  return (
    <div className="home-signal-strip">
      <div className="home-signal-strip__inner">
        <p className="home-signal-strip__statement" lang="ru">
          Тег может меняться. Дайджест фиксирует образ.
        </p>
        <div className="home-signal-strip__rail" aria-hidden="true" dir="ltr">
          <span className="home-signal-strip__tag">:tag</span>
          <span className="home-signal-strip__track">
            <span className="home-signal-strip__pulse" />
          </span>
          <span className="home-signal-strip__digest">@sha256</span>
        </div>
      </div>
    </div>
  );
}
