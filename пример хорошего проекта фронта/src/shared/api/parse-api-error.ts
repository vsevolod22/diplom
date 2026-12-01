const API_ERROR_KEYS = ['status', 'statusCode', 'detail', 'message', 'response', 'cause'] as const;
const DEFAULT_VALIDATION_ERROR_TYPE = 'value_error';

type ApiErrorRecord = Record<string, unknown>;

export type ApiValidationErrorDetail = {
  loc: (string | number)[];
  msg: string;
  type: string;
};

export type ApiErrorDetail = string | ApiValidationErrorDetail[];

export type ParsedApiError = {
  status?: number;
  detail?: ApiErrorDetail;
  message?: string;
};

// Проверяет, что значение можно безопасно читать как объект с произвольными полями.
const isRecord = (value: unknown): value is ApiErrorRecord => typeof value === 'object' && value !== null;

// Возвращает объект ошибки или `undefined`, если значение не объект.
const asRecord = (value: unknown): ApiErrorRecord | undefined => (isRecord(value) ? value : undefined);

// Нормализует непустую строку и отбрасывает пустые или пробельные значения.
const asString = (value: unknown): string | undefined => {
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

// Приводит число или строковый код статуса к числовому HTTP-статусу.
const asStatus = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && /^\d+$/.test(value)) {
    return Number(value);
  }

  return undefined;
};

// Возвращает первое определённое значение из списка кандидатов.
const firstDefined = <T>(...values: Array<T | undefined>): T | undefined =>
  values.find((value): value is T => value !== undefined);

// Очищает `loc` validation-ошибки и оставляет только строки и числа.
const normalizeLoc = (value: unknown): (string | number)[] =>
  Array.isArray(value)
    ? value.filter((item): item is string | number => typeof item === 'string' || typeof item === 'number')
    : [];

// Приводит один элемент validation detail к стабильной структуре.
const normalizeValidationError = (value: unknown): ApiValidationErrorDetail | undefined => {
  const record = asRecord(value);

  if (!record) {
    return undefined;
  }

  const msg = asString(record.msg);

  if (!msg) {
    return undefined;
  }

  return {
    loc: normalizeLoc(record.loc),
    msg,
    type: asString(record.type) ?? DEFAULT_VALIDATION_ERROR_TYPE,
  };
};

// Нормализует `detail` из строки, массива ошибок или вложенного объекта.
const normalizeDetail = (value: unknown): ApiErrorDetail | undefined => {
  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    const details = value
      .map((item) => {
        if (typeof item === 'string') {
          const msg = asString(item);

          return msg
            ? {
                loc: [],
                msg,
                type: DEFAULT_VALIDATION_ERROR_TYPE,
              }
            : undefined;
        }

        return normalizeValidationError(item);
      })
      .filter((item): item is ApiValidationErrorDetail => item !== undefined);

    return details.length > 0 ? details : undefined;
  }

  const record = asRecord(value);
  return firstDefined(asString(record?.message), asString(record?.msg));
};

// Собирает часто используемые вложенные части ошибки, чтобы не парсить их повторно.
const getErrorContext = (error: ApiErrorRecord) => {
  const response = asRecord(error.response);

  return {
    response,
    responseData: asRecord(response?.data),
    cause: asRecord(error.cause),
    detailRecord: asRecord(error.detail),
  };
};

// Определяет, похож ли объект на API-ошибку по ожидаемым служебным полям.
export const isApiErrorLike = (value: unknown): value is ApiErrorRecord => {
  const record = asRecord(value);

  return !!record && API_ERROR_KEYS.some((key) => key in record);
};

/**
 * Нормализует неизвестную ошибку API к статусу, detail и сообщению.
 * Принимает произвольную ошибку, возвращает объект для UI и retry-логики.
 */
export const getParsedErrorDetail = (error: unknown): ApiErrorDetail | undefined => parseApiError(error).detail;

export const parseApiError = (error: unknown): ParsedApiError => {
  if (typeof error === 'string') {
    return {
      detail: error,
      message: error,
    };
  }

  if (!isApiErrorLike(error)) {
    return {};
  }

  const { response, responseData, cause, detailRecord } = getErrorContext(error);
  const detail = firstDefined(
    normalizeDetail(error.detail),
    normalizeDetail(response?.detail),
    normalizeDetail(responseData?.detail),
    normalizeDetail(cause?.detail),
  );

  return {
    status: firstDefined(
      asStatus(error.status),
      asStatus(error.statusCode),
      asStatus(response?.status),
      asStatus(detailRecord?.status),
      asStatus(cause?.status),
    ),
    detail,
    message:
      typeof detail === 'string'
        ? detail
        : firstDefined(
            asString(error.message),
            asString(response?.statusText),
            asString(responseData?.message),
            asString(detailRecord?.message),
            asString(cause?.message),
          ),
  };
};
