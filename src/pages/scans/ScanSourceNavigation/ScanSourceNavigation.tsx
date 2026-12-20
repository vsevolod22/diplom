import { useEffect, useRef, type MouseEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { Container, Github } from 'lucide-react';
import {
  handoffLinkState,
  markImageScanDraftReturn,
  readImageScanHandoffMarker,
  releaseImageScanDraftFromGitHub,
} from '@/features/scan-create';
import { scanWorkspacePaths } from '@/features/scans/navigation';
import { ScanNavLink } from '@/shared/ui/navigation/ScanNavLink';
import './scan-source-navigation.css';

type ScanSourceNavigationProps = {
  source: 'image' | 'github';
  handoffMarker?: string | null;
  onImageToGitHub?: () => void;
};

function isPlainLeftClick(event: MouseEvent<HTMLAnchorElement>) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
}

export function ScanSourceNavigation({ source, handoffMarker, onImageToGitHub }: ScanSourceNavigationProps) {
  const location = useLocation();
  const incomingMarker = source === 'github' ? readImageScanHandoffMarker(location.state) : null;
  const mounted = useRef(false);

  useEffect(() => {
    if (source !== 'github') {
      return;
    }

    mounted.current = true;

    return () => {
      mounted.current = false;
      // Defer so a StrictMode setup/cleanup/setup cycle does not discard the handoff.
      queueMicrotask(() => {
        if (!mounted.current) {
          releaseImageScanDraftFromGitHub();
        }
      });
    };
  }, [source]);

  return (
    <nav className="scan-source-navigation" aria-labelledby="scan-source-label">
      <p id="scan-source-label">Источник проверки</p>
      <div className="scan-source-navigation__choices">
        <ScanNavLink
          to={scanWorkspacePaths(false).create}
          state={handoffLinkState(incomingMarker)}
          aria-current={source === 'image' ? 'page' : undefined}
          aria-label="Docker Hub"
          aria-describedby="scan-source-image"
          discover="none"
          prefetch="none"
          onClick={(event) => {
            if (source !== 'github' || !isPlainLeftClick(event)) {
              return;
            }

            markImageScanDraftReturn(incomingMarker);
          }}
        >
          <Container size={18} aria-hidden="true" />
          <span>
            Docker Hub <small id="scan-source-image">Образ контейнера</small>
          </span>
        </ScanNavLink>
        <ScanNavLink
          to="/scans/github"
          state={source === 'image' ? handoffLinkState(handoffMarker ?? null) : undefined}
          aria-current={source === 'github' ? 'page' : undefined}
          aria-label="Проверить коммит GitHub"
          discover="none"
          prefetch="none"
          onClick={(event) => {
            if (source !== 'image' || !isPlainLeftClick(event)) {
              return;
            }

            onImageToGitHub?.();
          }}
        >
          <Github size={18} aria-hidden="true" />
          <span>
            GitHub <small>Коммит репозитория</small>
          </span>
        </ScanNavLink>
      </div>
    </nav>
  );
}
