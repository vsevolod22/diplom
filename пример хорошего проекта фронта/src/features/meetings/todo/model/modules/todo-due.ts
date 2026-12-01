const padTimeUnit = (value: number) => value.toString().padStart(2, '0');

export const parseTodoDueValue = (value?: string | null) => {
  if (!value) {
    return { date: null, time: '' };
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return { date: null, time: '' };
  }

  return {
    date: parsed,
    time: `${padTimeUnit(parsed.getHours())}:${padTimeUnit(parsed.getMinutes())}`,
  };
};

export const combineTodoDueDateAndTime = (date: Date | null, time?: string | null) => {
  if (!date) {
    return null;
  }

  const [hoursStr = '0', minutesStr = '0'] = (time ?? '00:00').split(':');
  const hours = Number.parseInt(hoursStr, 10);
  const minutes = Number.parseInt(minutesStr, 10);
  const nextDate = new Date(date);
  nextDate.setHours(Number.isFinite(hours) ? hours : 0, Number.isFinite(minutes) ? minutes : 0, 0, 0);
  return nextDate.toISOString();
};
