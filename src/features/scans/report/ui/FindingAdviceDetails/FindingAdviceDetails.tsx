import type { AdviceLink, FindingAdvice } from '../../model/findingAdvice';
import './finding-advice-details.css';

function ExternalLink({ url, label }: AdviceLink) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
      {label}
    </a>
  );
}

export function FindingAdviceDetails({ advice }: { advice: FindingAdvice }) {
  return (
    <dl className="finding-advice-details">
      <div>
        <dt>Где найдено</dt>
        <dd>
          {advice.where}
          {advice.locationLink ? <div><ExternalLink {...advice.locationLink} /></div> : null}
        </dd>
      </div>
      <div>
        <dt>Что сделать</dt>
        <dd>{advice.action}</dd>
      </div>
      <div>
        <dt>Почему это важно</dt>
        <dd>{advice.why}</dd>
      </div>
      <div>
        <dt>Источник</dt>
        <dd>
          {advice.source}
          {advice.links.length > 0 ? (
            <div className="finding-advice-details__links">
              {advice.links.map((link) => <ExternalLink key={link.url} {...link} />)}
            </div>
          ) : null}
        </dd>
      </div>
    </dl>
  );
}
