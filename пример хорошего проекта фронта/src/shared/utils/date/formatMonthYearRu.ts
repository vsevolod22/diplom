export const formatMonthYearRu = (date: Date): string => {
  try {
    const month = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(date);
    const capMonth = month.charAt(0).toUpperCase() + month.slice(1);
    const year = date.getFullYear();
    return `${capMonth} ${year}`;
  } catch {
    return '';
  }
};
