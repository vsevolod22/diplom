// Feature-widget модуль: список встреч + action-dialog composition.
// MeetingsCard — feature-level widget, не чисто presentational компонент.
// Зависимости на settings/members/core/share — осознанные.
export { MeetingsCard } from './modules/MeetingsCard/MeetingsCard';
export { createColumns } from './modules/MeetingsCard/createColumns';
export type { ColumnKey, ColumnsConfig } from './modules/MeetingsCard/createColumns';
export type { MeetingsCardProps } from './modules/MeetingsCard/MeetingsCard';
export type { Meeting, MeetingsSortBy, MeetingsSortDir } from './model/types/meeting-list';
export { mapMeeting } from './model/mappers/map-meeting';
