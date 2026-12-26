import { z } from 'zod';
import type { Client, RequestConfig } from '@/shared/api/browser/request-client';
import { retryAfterDeadline } from './retryAfter';
import { getPasswordResetStatus as getGeneratedPasswordResetStatus } from '@/shared/api/generated/browser/client/getPasswordResetStatus';
import type { GetPasswordResetStatusQueryResponse } from '@/shared/api/generated/browser/types/GetPasswordResetStatus';

const AUTH_PATH = '/api/v1/auth';
const utf8 = new TextEncoder();
export const EMAIL_HINT = 'Введите корректный email: до 254 символов для адреса на латинице.';
export const PASSWORD_MIN_BYTES = 12;
export const PASSWORD_MAX_BYTES = 128;
export const PASSWORD_HINT =
  `От ${PASSWORD_MIN_BYTES} до ${PASSWORD_MAX_BYTES} символов для латиницы без диакритики, от ${PASSWORD_MIN_BYTES / 2} до ${PASSWORD_MAX_BYTES / 2} — для русских букв. ` +
  'Если они смешаны, границы зависят от состава пароля. Пробелы учитываются.';

export function authPasswordBytes(value: string): number {
  return utf8.encode(value).length;
}

export function validAuthPassword(value: string): boolean {
  const bytes = authPasswordBytes(value);

  return bytes >= PASSWORD_MIN_BYTES && bytes <= PASSWORD_MAX_BYTES;
}

export function validAuthEmail(email: string): boolean {
  return utf8.encode(email).length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function normalizeAuthEmail(value: string): string | null {
  const email = value.trim().toLowerCase();

  return validAuthEmail(email) ? email : null;
}

export function validResetToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

export const passwordResetStatusSchema = z.discriminatedUnion('available', [
  z.object({ available: z.literal(true), delivery: z.literal('configured') }).strict(),
  z
    .object({
      available: z.literal(false),
      reason: z.enum(['DELIVERY_NOT_CONFIGURED', 'DELIVERY_CONFIGURATION_INVALID', 'AUTH_UNAVAILABLE']),
      action: z.literal('CONTACT_OPERATOR'),
    })
    .strict(),
]);
export type PasswordResetStatus = z.infer<typeof passwordResetStatusSchema>;

const errorContracts = {
  INVALID_INPUT: { status: 400, message: 'Проверьте заполненные поля и длину пароля.' },
  INVALID_RESET_TOKEN: { status: 400, message: 'Ссылка недействительна или уже использована.' },
  UNAUTHORIZED: { status: 401, message: 'Войдите в аккаунт заново.' },
  INVALID_CREDENTIALS: { status: 401, message: 'Неверный текущий пароль.' },
  INVALID_ORIGIN: { status: 403, message: 'Сервер отклонил запрос с этого адреса сайта.' },
  INVALID_CONTENT_TYPE: { status: 415, message: 'Сервер отклонил формат запроса.' },
  RATE_LIMITED: { status: 429, message: 'Слишком много попыток. Попробуйте позже.' },
  AUTH_UNAVAILABLE: { status: 503, message: 'Сервис аккаунтов временно недоступен.' },
  AUTH_BUSY: { status: 503, message: 'Сервис аккаунтов занят. Попробуйте позже.' },
  PASSWORD_RESET_UNAVAILABLE: { status: 503, message: 'Восстановление пароля сейчас недоступно.' },
  PASSWORD_RESET_BUSY: { status: 503, message: 'Сервис восстановления занят. Попробуйте позже.' },
} as const;
type SecurityErrorCode = keyof typeof errorContracts | 'UNKNOWN';
const errorEnvelope = z.object({ errorCode: z.string() }).strict();
const acceptedEnvelope = z.object({ status: z.literal('accepted') }).strict();

export class AuthSecurityError extends Error {
  constructor(
    message: string,
    readonly code: SecurityErrorCode = 'UNKNOWN',
    readonly recheckSession = true,
    /** Absolute deadline from Retry-After for RATE_LIMITED, or null when unknown. */
    readonly retryAt: number | null = null,
  ) {
    super(message);
    this.name = 'AuthSecurityError';
  }
}

function uncertainResponse(): AuthSecurityError {
  return new AuthSecurityError('Не удалось подтвердить результат запроса. Он мог выполниться.');
}

async function requestAuthUrl(url: string, options: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, {
      ...options,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    });
  } catch {
    // Never surface fetch/JSON errors that may contain request details.
    throw uncertainResponse();
  }
}

function request(path: string, options: RequestInit): Promise<Response> {
  return requestAuthUrl(`${AUTH_PATH}/${path}`, options);
}

function isKnownSecurityErrorCode(code: string): code is keyof typeof errorContracts {
  return Object.hasOwn(errorContracts, code);
}

async function rejectResponse(response: Response): Promise<never> {
  const envelope = errorEnvelope.safeParse(await response.json().catch(() => null));

  if (!envelope.success || !isKnownSecurityErrorCode(envelope.data.errorCode)) {
    throw uncertainResponse();
  }

  const code = envelope.data.errorCode;
  const contract = errorContracts[code];

  if (response.status !== contract.status) {
    throw uncertainResponse();
  }

  throw new AuthSecurityError(
    contract.message,
    code,
    response.status >= 500 || code === 'UNAUTHORIZED',
    code === 'RATE_LIMITED' ? retryAfterDeadline(response) : null,
  );
}

function invalidResetReadiness() {
  return new AuthSecurityError('Не удалось проверить доступность восстановления.', 'UNKNOWN', false);
}

const resetReadinessClient: Client = async <TData>(config: RequestConfig) => {
  const { method, url, params, data, headers, signal } = config;

  if (
    method !== 'GET' ||
    url !== `${AUTH_PATH}/password-reset/status` ||
    params !== undefined ||
    data !== undefined ||
    headers !== undefined
  ) {
    throw invalidResetReadiness();
  }

  const response = await requestAuthUrl(url, { method, signal });

  if (response.status !== 200) {
    return rejectResponse(response);
  }

  const parsed = passwordResetStatusSchema.safeParse(await response.json().catch(() => null));

  if (!parsed.success) {
    throw invalidResetReadiness();
  }

  const payload: GetPasswordResetStatusQueryResponse = parsed.data;

  // The generic port serves only the guarded operation above.
  return {
    data: payload as TData,
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  };
};

export async function getPasswordResetStatus(signal?: AbortSignal): Promise<PasswordResetStatus> {
  const { data } = await getGeneratedPasswordResetStatus({ client: resetReadinessClient, signal });

  return data;
}

async function postEmpty(
  path: 'change-password' | 'revoke-all' | 'password-reset/confirm',
  body: object,
): Promise<void> {
  const response = await request(path, { method: 'POST', body: JSON.stringify(body) });

  if (response.status !== 204) {
    await rejectResponse(response);
  }
}

function requirePassword(password: string): void {
  if (!validAuthPassword(password)) {
    throw new AuthSecurityError(PASSWORD_HINT, 'INVALID_INPUT', false);
  }
}

export function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  requirePassword(currentPassword);
  requirePassword(newPassword);

  return postEmpty('change-password', { currentPassword, newPassword });
}

export function revokeAllSessions(currentPassword: string): Promise<void> {
  requirePassword(currentPassword);

  return postEmpty('revoke-all', { currentPassword });
}

export async function requestPasswordReset(value: string): Promise<void> {
  const email = normalizeAuthEmail(value);

  if (!email) {
    throw new AuthSecurityError(EMAIL_HINT, 'INVALID_INPUT', false);
  }

  const response = await request('password-reset/request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });

  if (response.status !== 202) {
    return rejectResponse(response);
  }

  if (!acceptedEnvelope.safeParse(await response.json().catch(() => null)).success) {
    throw uncertainResponse();
  }
}

export function confirmPasswordReset(token: string, newPassword: string): Promise<void> {
  requirePassword(newPassword);

  if (!validResetToken(token)) {
    throw new AuthSecurityError(
      'Откройте действительную ссылку восстановления из письма.',
      'INVALID_RESET_TOKEN',
      false,
    );
  }

  return postEmpty('password-reset/confirm', { token, newPassword });
}

export function securityErrorMessage(error: unknown): string {
  return error instanceof AuthSecurityError ? error.message : uncertainResponse().message;
}

export function shouldRecheckSession(error: unknown): boolean {
  return !(error instanceof AuthSecurityError) || error.recheckSession;
}
