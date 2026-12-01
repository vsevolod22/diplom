const AM_PM_REGEXP = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i;
const PLAIN_TIME_REGEXP = /^(\d{1,2}):(\d{2})$/;

const clampToRange = (value: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) {
    return min;
  }
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
};

export const combineDateAndTimeToISO = (date: Date, time: string): string => {
  const normalizedTime = (time ?? '').trim();
  const amPmMatch = normalizedTime.match(AM_PM_REGEXP);
  const plainMatch = normalizedTime.match(PLAIN_TIME_REGEXP);

  let hours = 0;
  let minutes = 0;

  if (amPmMatch) {
    const [, hourPart, minutePart, periodRaw] = amPmMatch;
    hours = Number.parseInt(hourPart, 10);
    minutes = Number.parseInt(minutePart, 10);
    const period = periodRaw.toUpperCase();
    if (period === 'PM' && hours !== 12) {
      hours += 12;
    } else if (period === 'AM' && hours === 12) {
      hours = 0;
    }
  } else if (plainMatch) {
    const [, hourPart, minutePart] = plainMatch;
    hours = Number.parseInt(hourPart, 10);
    minutes = Number.parseInt(minutePart, 10);
  }

  const safeHours = clampToRange(hours, 0, 23);
  const safeMinutes = clampToRange(minutes, 0, 59);

  const baseDate = Number.isNaN(date?.getTime()) ? new Date() : new Date(date.getTime());
  baseDate.setHours(safeHours, safeMinutes, 0, 0);
  return baseDate.toISOString();
};
