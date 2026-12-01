// Хранит вкладки раздела компании.
export const companyTabs = [
  { value: 'users', label: 'tabs.users' },
  { value: 'roles', label: 'tabs.roles' },
] as const;

// Возвращает возможные значения вкладок компании.
export type CompanyTabValue = (typeof companyTabs)[number]['value'];
