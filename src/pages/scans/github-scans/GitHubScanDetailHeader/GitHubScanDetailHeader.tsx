import type { Ref } from 'react';
import { ArrowLeft, GitCommitHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { gitHubCommitIdentity } from '../../github-compare/githubComparison';
import { GITHUB_SCANS } from '../scanQueries';

type Props = {
  title: string;
  headingRef: Ref<HTMLHeadingElement>;
  commitUrl?: string;
};

export function GitHubScanDetailHeader({ title, headingRef, commitUrl }: Props) {
  const commit = commitUrl ? gitHubCommitIdentity(commitUrl) : null;

  return (
    <header className="github-scans__detail-header">
      <div className="report-v2__topbar">
        <nav className="report-v2__breadcrumb" aria-label="Путь к проверке">
          <Link to={GITHUB_SCANS}>
            <ArrowLeft size={17} aria-hidden="true" /> К проверкам GitHub
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Проверка</span>
        </nav>
      </div>
      <div className="scan-a1__lead">
        <div className="scan-a1__lead-copy">
          <h1 className="github-scans__title" ref={headingRef} tabIndex={-1}>
            <span className="github-scans__title-icon" aria-hidden="true">
              <GitCommitHorizontal size={21} strokeWidth={1.7} />
            </span>
            <span className="github-scans__title-text">{title}</span>
          </h1>
          {commit ? (
            <p className="scan-a1__reference github-scans__reference">
              <a
                className="github-scans__repo"
                href={`https://github.com/${commit.repository}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {commit.repository}
              </a>
              <span className="github-scans__reference-sep" aria-hidden="true">
                ·
              </span>
              <a
                className="github-scans__sha"
                href={`https://github.com/${commit.repository}/commit/${commit.sha}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={commit.sha}
                title={commit.sha}
              >
                <code>{commit.sha.slice(0, 7)}</code>
              </a>
            </p>
          ) : null}
        </div>
      </div>
    </header>
  );
}
