import { allRolesSchema } from '@/shared/api/kubb/zod';
import type { CompanyUserCreateDTO } from '@/shared/api/kubb/types';
import { isValidCompanyParticipantEmail, normalizeCompanyParticipantString } from './company-participants';

type ParticipantImportField = 'admin' | 'email' | 'is_admin' | 'role' | 'spec';

const PARTICIPANT_IMPORT_DEFAULT_FIELDS: ParticipantImportField[] = ['email', 'spec', 'role', 'is_admin'];

const PARTICIPANT_IMPORT_HEADER_ALIASES: Record<string, ParticipantImportField> = {
  admin: 'admin',
  email: 'email',
  'e-mail': 'email',
  is_admin: 'is_admin',
  mail: 'email',
  position: 'spec',
  role: 'role',
  spec: 'spec',
  username: 'email',
  work_email: 'email',
  'work-email': 'email',
  admin_flag: 'admin',
  role_key: 'role',
  роль: 'role',
  должность: 'spec',
  почта: 'email',
};

const PARTICIPANT_IMPORT_BOOLEAN_VALUES = new Map<string, boolean>([
  ['1', true],
  ['0', false],
  ['true', true],
  ['false', false],
  ['yes', true],
  ['no', false],
  ['y', true],
  ['n', false],
  ['да', true],
  ['нет', false],
]);

export interface AdminCompanyParticipantImportEntry extends CompanyUserCreateDTO {
  line: number;
}

export interface AdminCompanyParticipantsFileParseResult {
  entries: AdminCompanyParticipantImportEntry[];
  warnings: string[];
}

const normalizeHeaderValue = (value: string) => value.trim().toLowerCase().replace(/\s+/g, '_');

const detectLineDelimiter = (line: string) => {
  const delimiterCandidates = [';', ',', '\t'] as const;

  let matchedDelimiter: (typeof delimiterCandidates)[number] | null = null;
  let matchedCount = 0;

  for (const delimiter of delimiterCandidates) {
    const currentCount = line.split(delimiter).length - 1;

    if (currentCount > matchedCount) {
      matchedDelimiter = delimiter;
      matchedCount = currentCount;
    }
  }

  return matchedDelimiter;
};

const splitDelimitedLine = (line: string, delimiter: string | null) => {
  if (!delimiter) {
    return [line.trim()];
  }

  const values: string[] = [];
  let currentValue = '';
  let isQuoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const symbol = line[index];
    const nextSymbol = line[index + 1];

    if (symbol === '"') {
      if (isQuoted && nextSymbol === '"') {
        currentValue += '"';
        index += 1;
        continue;
      }

      isQuoted = !isQuoted;
      continue;
    }

    if (symbol === delimiter && !isQuoted) {
      values.push(currentValue.trim());
      currentValue = '';
      continue;
    }

    currentValue += symbol;
  }

  values.push(currentValue.trim());

  return values;
};

const resolveParticipantImportFields = (cells: string[]) => {
  const mappedFields = cells.map(
    (cell) => PARTICIPANT_IMPORT_HEADER_ALIASES[normalizeHeaderValue(cell)] ?? null,
  );
  const hasHeader = mappedFields.some((field) => field !== null);

  if (hasHeader) {
    return {
      hasHeader: true,
      fields: mappedFields.map((field, index) => field ?? PARTICIPANT_IMPORT_DEFAULT_FIELDS[index] ?? null),
    };
  }

  return {
    hasHeader: false,
    fields: cells.map((_, index) => PARTICIPANT_IMPORT_DEFAULT_FIELDS[index] ?? null),
  };
};

const resolveParticipantImportRole = (value: string | null) => {
  if (!value) {
    return null;
  }

  const normalizedRoleValue = value.toLowerCase();
  const mappedRoleValue =
    normalizedRoleValue === 'суперадмин'
      ? 'super_admin'
      : normalizedRoleValue === 'админ'
        ? 'admin'
        : normalizedRoleValue === 'пользователь'
          ? 'user'
          : normalizedRoleValue;

  const parsedRole = allRolesSchema.safeParse(mappedRoleValue);

  return parsedRole.success ? parsedRole.data : null;
};

const resolveParticipantImportBoolean = (value: string | null) => {
  if (!value) {
    return null;
  }

  return PARTICIPANT_IMPORT_BOOLEAN_VALUES.get(value.toLowerCase()) ?? null;
};

const normalizeParticipantSpec = (value: string | null) =>
  normalizeCompanyParticipantString(value) ?? undefined;

export const parseAdminCompanyParticipantsFileText = (
  text: string,
): AdminCompanyParticipantsFileParseResult => {
  const rows = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (rows.length === 0) {
    return {
      entries: [],
      warnings: ['Файл пустой. Добавьте хотя бы один email участника.'],
    };
  }

  const delimiter = detectLineDelimiter(rows[0]);
  const firstRowCells = splitDelimitedLine(rows[0], delimiter);
  const { fields, hasHeader } = resolveParticipantImportFields(firstRowCells);
  const entries: AdminCompanyParticipantImportEntry[] = [];
  const warnings: string[] = [];

  for (let rowIndex = hasHeader ? 1 : 0; rowIndex < rows.length; rowIndex += 1) {
    const currentLine = rows[rowIndex];
    const cells = splitDelimitedLine(currentLine, delimiter);
    const participantRow: Record<ParticipantImportField, string | null> = {
      admin: null,
      email: null,
      is_admin: null,
      role: null,
      spec: null,
    };

    for (const [index, field] of fields.entries()) {
      if (!field) {
        continue;
      }

      participantRow[field] = normalizeCompanyParticipantString(cells[index]) ?? null;
    }

    const email = participantRow.email?.toLowerCase() ?? null;

    if (!email || !isValidCompanyParticipantEmail(email)) {
      warnings.push(`Строка ${rowIndex + 1}: пропущена из-за некорректного email.`);
      continue;
    }

    const role = resolveParticipantImportRole(participantRow.role);
    const isAdmin = resolveParticipantImportBoolean(participantRow.is_admin);
    const admin = resolveParticipantImportBoolean(participantRow.admin);

    if (participantRow.role && !role) {
      warnings.push(`Строка ${rowIndex + 1}: роль "${participantRow.role}" не распознана, используем user.`);
    }

    const effectiveRole = role ?? (isAdmin === true || admin === true ? 'admin' : undefined);

    entries.push({
      line: rowIndex + 1,
      email,
      spec: normalizeParticipantSpec(participantRow.spec),
      role: effectiveRole,
      is_admin: isAdmin ?? undefined,
      admin: admin ?? undefined,
    });
  }

  if (entries.length === 0 && warnings.length === 0) {
    warnings.push('Не удалось распознать ни одной строки с участником.');
  }

  return {
    entries,
    warnings,
  };
};
