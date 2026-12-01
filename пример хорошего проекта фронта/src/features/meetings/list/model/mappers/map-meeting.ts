import type { MeetingDTO } from '@/shared/api/kubb/types';
import { basicFormatDate, parseRussianDate, sanitizeAvatar } from '@/shared/utils';
import type { Meeting, MeetingParticipant } from '../types/meeting-list';
import { normalizeMeetingAccess } from '@/features/meetings/core';

const formatDurationFromSeconds = (duration?: unknown) => {
  const parsed = typeof duration === 'string' ? Number.parseInt(duration, 10) : duration;
  const seconds = typeof parsed === 'number' && Number.isFinite(parsed) ? Math.floor(parsed) : null;

  if (seconds === null || seconds < 0) {
    return '00:00';
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) {
    return [hours, minutes, secs].map((part) => String(part).padStart(2, '0')).join(':');
  }

  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const mapMemberToParticipant = (member: unknown, index: number): MeetingParticipant | null => {
  if (!member || typeof member !== 'object') {
    return {
      id: `meeting-member-${index}`,
      name: null,
      email: null,
      avatar: null,
    };
  }

  const candidate = member as {
    id?: string;
    user_id?: string;
    userId?: string;
    uuid?: string;
    email?: string;
    full_name?: string;
    name?: string;
    image_url?: string | null;
    avatar?: string | null;
  };

  const idCandidates = [candidate.id, candidate.user_id, candidate.userId, candidate.uuid, candidate.email];
  const resolvedId = idCandidates.find(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );
  const id = resolvedId ?? `meeting-member-${index}`;

  const avatar = sanitizeAvatar(candidate.image_url ?? candidate.avatar);

  const name = candidate.full_name ?? candidate.name ?? candidate.email ?? null;
  const email = candidate.email ?? null;

  return { id, name, email, avatar };
};

const formatMeetingDateParts = (iso?: string | null) => {
  if (!iso) {
    return { startDate: null, dateLabel: '', timeLabel: '' };
  }

  const formatted = basicFormatDate(iso);
  const parsed = parseRussianDate(formatted);
  const parts = parsed.split(' ');
  const timeCandidate = parts.pop();
  const hasTime = Boolean(timeCandidate && /\d{2}:\d{2}/.test(timeCandidate));

  return {
    startDate: iso,
    dateLabel: hasTime ? parts.join(' ') : parsed,
    timeLabel: hasTime ? (timeCandidate ?? '') : '',
  };
};

export const mapMeeting = (m: MeetingDTO): Meeting => {
  const { role, companyId } = normalizeMeetingAccess(m);

  return {
    id: m.id,
    title: m.title ?? '',
    role,
    duration: formatDurationFromSeconds(
      (m as { record_duration_sec?: number | string | null }).record_duration_sec,
    ),
    project: m.project_title ?? '',
    projectId: m.project_id ?? null,
    companyId,
    ...formatMeetingDateParts(m.start_datetime),
    participants: Array.isArray(m.members)
      ? (() => {
          const seenParticipants = new Set<string>();
          return m.members
            .map((member, index) =>
              typeof member === 'string'
                ? {
                    id: member,
                    name: member,
                    email: null,
                    avatar: null,
                  }
                : mapMemberToParticipant(member, index),
            )
            .filter((participant): participant is MeetingParticipant => participant !== null)
            .filter((participant) => {
              if (!participant.id) {
                return false;
              }
              if (seenParticipants.has(participant.id)) {
                return false;
              }
              seenParticipants.add(participant.id);
              return true;
            });
        })()
      : [],
    accesses: [],
    speakers: [],
  };
};
