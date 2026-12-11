import { Container, Github } from 'lucide-react';
import { scanWorkspacePaths } from '@/features/scans/navigation';
import { ScanNavLink } from '@/shared/ui/navigation/ScanNavLink';
import './scan-source-navigation.css';

type ScanSourceNavigationProps = {
  source: 'image' | 'github';
};

export function ScanSourceNavigation({ source }: ScanSourceNavigationProps) {
  return (
    <nav className="scan-source-navigation" aria-label="Источник проверки">
      <ScanNavLink
        to={scanWorkspacePaths(false).create}
        aria-current={source === 'image' ? 'page' : undefined}
        discover="none"
        prefetch="none"
      >
        <Container size={18} aria-hidden="true" />
        Docker Hub
      </ScanNavLink>
      <ScanNavLink
        to="/scans/github"
        aria-current={source === 'github' ? 'page' : undefined}
        aria-label="Проверить коммит GitHub"
        discover="none"
        prefetch="none"
      >
        <Github size={18} aria-hidden="true" />
        GitHub
      </ScanNavLink>
    </nav>
  );
}
