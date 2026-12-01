import { getInitials } from '@/shared/utils/getInitials/getInitials';

interface ParticipantDisplaySource {
  name: string | null | undefined;
  email: string | null | undefined;
}

interface BuildParticipantDisplayOptions {
  source: ParticipantDisplaySource;
  fallbackName: string;
}

export interface ParticipantDisplayMeta {
  displayName: string;
  initials: string;
}

export const resolveParticipantDisplayName = ({
  source,
  fallbackName,
}: BuildParticipantDisplayOptions): string => {
  return source.name ?? source.email ?? fallbackName;
};

export const resolveParticipantInitials = ({
  source,
  fallbackName,
}: BuildParticipantDisplayOptions): string => {
  const initialsSource = source.name ?? source.email ?? fallbackName;
  return (getInitials(initialsSource) || '').padEnd(2, '?');
};

export const buildParticipantDisplayMeta = (
  options: BuildParticipantDisplayOptions,
): ParticipantDisplayMeta => {
  return {
    displayName: resolveParticipantDisplayName(options),
    initials: resolveParticipantInitials(options),
  };
};
