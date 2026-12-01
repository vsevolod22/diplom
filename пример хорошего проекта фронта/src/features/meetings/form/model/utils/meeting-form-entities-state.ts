import type { MeetingProjectOption } from '../types/meeting-project-option';

interface MeetingProjectLike {
  /** Идентификатор проекта из разных источников. */
  id?: unknown;
  /** Название проекта из разных источников. */
  title?: unknown;
}

/** Возвращает очищенную непустую строку или `null`. */
const normalizeNonEmptyString = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
};

/**
 * Нормализует список проектов в формат опций для `MeetingBasicInfo`.
 */
export const toMeetingFormProjectOptions = (
  projects: readonly MeetingProjectLike[],
): MeetingProjectOption[] =>
  projects
    .map((project) => {
      const id = normalizeNonEmptyString(project.id);
      if (!id) {
        return null;
      }

      return {
        id,
        title: normalizeNonEmptyString(project.title),
      };
    })
    .filter((project): project is MeetingProjectOption => Boolean(project));

/** Безопасно извлекает выбранный `projectId` из произвольного значения формы. */
export const resolveSelectedMeetingProjectId = (projectIdValue: unknown): string | null =>
  normalizeNonEmptyString(projectIdValue);
