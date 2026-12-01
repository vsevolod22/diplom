import type { Participant } from '@/features/participants';
import type { MeetingDTO } from '@/shared/api/kubb/types';
import { sanitizeAvatar } from '@/shared/utils';
import type { MeetingRecordingAsset } from '../types';

export type MeetingDtoWithRecording = MeetingDTO & {
  record_url?: string | null;
  record_duration_sec?: number | null;
};

export const formatDurationFromSeconds = (duration?: unknown) => {
  const parsed = typeof duration === 'string' ? Number.parseInt(duration, 10) : duration;
  const seconds = typeof parsed === 'number' && Number.isFinite(parsed) ? Math.floor(parsed) : null;
  if (seconds === null || seconds < 0) return '00:00';

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) {
    return [hours, minutes, secs].map((part) => String(part).padStart(2, '0')).join(':');
  }
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export const formatDateTime = (iso: string | null | undefined, locale: string) => {
  if (!iso) return '—';

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';

  try {
    return new Intl.DateTimeFormat(locale || 'ru-RU', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString();
  }
};

export const extractPlatform = (url?: string | null) => {
  if (!url) return '—';

  try {
    const { hostname } = new URL(url);
    const cleanHost = hostname.replace(/^www\./, '');
    const platform = cleanHost.split('.').shift();
    return platform ? platform.toLowerCase() : cleanHost.toLowerCase() || '—';
  } catch {
    return url;
  }
};

const resolveMemberId = (member: unknown): string | null => {
  if (!member || typeof member !== 'object') return null;

  for (const key of ['user_id', 'userId', 'id', 'uuid', 'email']) {
    const value = (member as Record<string, unknown>)[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
};

const mapMemberToParticipant = (member: unknown): Participant | null => {
  if (typeof member === 'string') {
    const id = member.trim();
    if (!id) return null;
    return { id, name: member, email: null, avatar: null, position: null, role: null, access: null };
  }

  if (!member || typeof member !== 'object') return null;

  const objectMember = member as Record<string, unknown>;
  const id = resolveMemberId(objectMember) ?? `meeting-member-${Math.random().toString(36).slice(2, 11)}`;
  const nameCandidate =
    objectMember.full_name ?? objectMember.name ?? objectMember.email ?? objectMember.username ?? objectMember.display_name;
  const positionCandidate = (objectMember.post ?? objectMember.position) as string | undefined;
  const roleCandidate = (objectMember.role ?? objectMember.role_name) as string | undefined;
  const accessCandidate = objectMember.access as string | undefined;

  return {
    id,
    name: typeof nameCandidate === 'string' ? nameCandidate : null,
    email: typeof objectMember.email === 'string' ? objectMember.email : null,
    avatar: sanitizeAvatar(objectMember.image_url ?? objectMember.avatar),
    position: typeof positionCandidate === 'string' ? positionCandidate : null,
    role: typeof roleCandidate === 'string' ? roleCandidate : null,
    access: typeof accessCandidate === 'string' ? accessCandidate : null,
  };
};

export const mapMembersToParticipants = (members: MeetingDTO['members']): Participant[] => {
  if (!Array.isArray(members)) return [];

  const result: Participant[] = [];
  const seen = new Set<string>();
  for (const rawMember of members) {
    const participant = mapMemberToParticipant(rawMember);
    if (!participant || seen.has(participant.id)) continue;
    seen.add(participant.id);
    result.push(participant);
  }
  return result;
};

const formatDurationLabel = (seconds?: number | null) => {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return [hrs > 0 ? String(hrs) : null, String(mins).padStart(2, '0'), String(secs).padStart(2, '0')]
    .filter(Boolean)
    .join(':');
};

export const buildRecording = (
  payload: MeetingDtoWithRecording,
  placeholder: MeetingRecordingAsset,
): MeetingRecordingAsset | null => {
  if (!payload.record_url) return null;

  const durationLabel = formatDurationLabel(payload.record_duration_sec);
  const { mimeType } = (() => {
    try {
      const path = new URL(payload.record_url).pathname.toLowerCase();
      if (/\.(mp4|m4v|webm|mov)$/i.test(path)) return { mimeType: 'video/mp4' };
      if (/\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(path)) return { mimeType: 'audio/mp3' };
    } catch {
      // ignore, fallback below
    }
    return { mimeType: placeholder.source.type ?? 'video/mp4' };
  })();

  return {
    ...placeholder,
    title: '',
    durationLabel: durationLabel ?? placeholder.durationLabel,
    downloadUrl: payload.record_url,
    poster: undefined,
    source: { ...placeholder.source, src: payload.record_url, type: mimeType },
  };
};
