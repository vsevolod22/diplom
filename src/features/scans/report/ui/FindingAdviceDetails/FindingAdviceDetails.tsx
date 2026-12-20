import type { AdviceLink, FindingAdvice } from '../../model/findingAdvice';
import './finding-advice-details.css';

function ExternalLink({ url, label }: AdviceLink) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
      {label}
    </a>
  );
}

function SourceLinks({ links }: { links: AdviceLink[] }) {
  if (links.length === 0) {
    return null;
  }

  return (
    <div className="finding-advice-details__links">
      {links.map((link) => (
        <ExternalLink key={link.url} {...link} />
      ))}
    </div>
  );
}

export function FindingAdviceDetails({
  advice,
  descriptionLabel = 'Описание CVE',
}: {
  advice: FindingAdvice;
  descriptionLabel?: string;
}) {
  const description = advice.description;

  if (description) {
    return (
      <dl className="finding-advice-details finding-advice-details--vulnerability">
        <div className="finding-advice-details__item finding-advice-details__item--action">
          <dt>Что сделать</dt>
          <dd>{advice.action}</dd>
        </div>
        {advice.applicability ? (
          <div className="finding-advice-details__applicability">
            <dt>Применимость описания</dt>
            <dd>{advice.applicability}</dd>
          </div>
        ) : null}
        <div className="finding-advice-details__item finding-advice-details__item--cve">
          <dt>{descriptionLabel}</dt>
          <dd>
            <p className="finding-advice-details__assessment">{description.assessment}</p>
            {description.quote !== null ? (
              <blockquote className="finding-advice-details__quote">
                <p>«{description.quote}»</p>
                <footer>
                  {description.source ? `Источник описания: ${description.source}` : null}
                  {description.notes.length
                    ? `${description.source ? ' · ' : ''}${description.notes.join(', ')}`
                    : null}
                </footer>
              </blockquote>
            ) : (
              <p>{description.fallback}</p>
            )}
            <SourceLinks links={advice.links} />
          </dd>
        </div>
        <div className="finding-advice-details__item finding-advice-details__item--source">
          <dt>Источник исправления</dt>
          <dd>{advice.source}</dd>
        </div>
      </dl>
    );
  }

  return (
    <dl className="finding-advice-details">
      <div className="finding-advice-details__item">
        <dt>Где найдено</dt>
        <dd>
          {advice.where}
          {advice.locationLink ? (
            <div>
              <ExternalLink {...advice.locationLink} />
            </div>
          ) : null}
        </dd>
      </div>
      <div className="finding-advice-details__item">
        <dt>Что сделать</dt>
        <dd>{advice.action}</dd>
      </div>
      {advice.applicability ? (
        <div className="finding-advice-details__applicability">
          <dt>Применимость описания</dt>
          <dd>{advice.applicability}</dd>
        </div>
      ) : null}
      <div className="finding-advice-details__item">
        <dt>Почему это важно</dt>
        <dd>{advice.why}</dd>
      </div>
      <div className="finding-advice-details__item finding-advice-details__item--source">
        <dt>Источник</dt>
        <dd>
          {advice.source}
          <SourceLinks links={advice.links} />
        </dd>
      </div>
    </dl>
  );
}
