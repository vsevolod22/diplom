// OpenAPI-описание публичного API OCI / VISION для Scalar.
// Две операции (GET /api/v1/browser/scans и GET /api/v1/auth/password-reset/status)
// берутся из contracts/browser/openapi.json; остальные описаны здесь и проверяются
// build.mjs по реальным NestJS-контроллерам и public-stand.nginx.conf.

const cookieSecurity = [{ demoSession: [] }];
const publicSecurity = [];
const optionalCookieSecurity = [{}, { demoSession: [] }];

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const paramRef = (name) => ({ $ref: `#/components/parameters/${name}` });
const headerRef = (name) => ({ $ref: `#/components/headers/${name}` });

const noStoreHeaders = { 'Cache-Control': headerRef('NoStore') };
const jsonContent = (schema) => ({ 'application/json': { schema } });
const response = (description, schema, extra = {}) => ({
  description,
  headers: noStoreHeaders,
  ...(schema ? { content: jsonContent(schema) } : {}),
  ...extra,
});
const plainResponse = (description, schema, extra = {}) => ({
  description,
  ...(schema ? { content: jsonContent(schema) } : {}),
  ...extra,
});
const errorResponse = (description, extra = {}) =>
  plainResponse(description, ref('ErrorResponse'), extra);
const noContentResponse = (description, extra = {}) => ({
  description,
  headers: noStoreHeaders,
  ...extra,
});
const emptyObjectSchema = {
  type: 'object',
  additionalProperties: false,
  maxProperties: 0,
};

const commonAuthErrors = {
  400: errorResponse('Некорректный ввод или недопустимый запрос (INVALID_INPUT).'),
  401: errorResponse('Сессия отсутствует, отозвана или истекла (UNAUTHORIZED).'),
  403: errorResponse(
    'Запрещено: Origin не совпадает с AUTH_ORIGIN (INVALID_ORIGIN), субъект не совпадает (SUBJECT_MISMATCH) или доступ к браузерному API отключён (SCAN_ACCESS_DISABLED / INVALID_BROWSER_REQUEST).',
  ),
  415: errorResponse('Ожидается application/json и допустимый Content-Length (INVALID_CONTENT_TYPE).'),
  503: errorResponse('Хранилище аккаунтов временно недоступно (AUTH_UNAVAILABLE).'),
};

const commonBrowserErrors = {
  401: errorResponse('Нет действительной сессии demo_session (UNAUTHORIZED).'),
  403: errorResponse(
    'Запрещено: доступ к браузерному API отключён (SCAN_ACCESS_DISABLED), аккаунт не допущен (SCAN_ACCESS_DENIED), запрос помечен cross-site или содержит Authorization (INVALID_BROWSER_REQUEST), либо Origin не совпал с AUTH_ORIGIN (INVALID_ORIGIN).',
  ),
  503: errorResponse('Сервис или хранилище временно недоступны (AUTH_UNAVAILABLE / SCANNER_UNAVAILABLE / LLM_UNAVAILABLE и др.).'),
};

const mutationJsonHeaders = (extra = []) => [paramRef('OriginHeader'), ...extra];

function queryParameter(name, description, schema, required = false) {
  return { name, in: 'query', required, description, schema };
}

function pathParameter(name, description, schema) {
  return { name, in: 'path', required: true, description, schema };
}

function headerParameter(name, description, schema, required = true) {
  return { name, in: 'header', required, description, schema };
}

const originParameter = () => paramRef('OriginHeader');
const archiveSubjectParameter = () => paramRef('ArchiveSubjectHeader');
const scanIdPath = () => paramRef('ScanId');
const scanIdV4Path = () => paramRef('ScanIdV4');

const reportViewParameters = (kind, extraFilterParams = []) => [
  queryParameter(
    'view',
    'Режим страничного представления отчёта. Если параметр отсутствует, используется legacy-режим cursor/limit.',
    { type: 'string', enum: ['report-v1'] },
  ),
  queryParameter(
    'limit',
    'Размер страницы. В режиме report-v1 допустимы 5, 7, 10, 25 или 50 (по умолчанию 25). В legacy-режиме — целое 1..100 (по умолчанию 50).',
    {
      oneOf: [
        { type: 'integer', enum: [5, 7, 10, 25, 50] },
        { type: 'integer', minimum: 1, maximum: 100 },
      ],
    },
  ),
  queryParameter(
    'cursor',
    'Курсор следующей страницы из предыдущего ответа (nextCursor). В report-v1 это непрозрачный base64url-токен, привязанный к фильтрам и снимку отчёта; в legacy-режиме — десятичное смещение.',
    { type: 'string' },
  ),
  ...extraFilterParams,
  queryParameter(
    'sort',
    kind === 'vuln'
      ? 'Сортировка уязвимостей (по умолчанию severity:desc).'
      : kind === 'sbom'
        ? 'Сортировка компонентов SBOM (по умолчанию name:asc).'
        : 'Сортировка находок секретов (по умолчанию ruleId:asc).',
    {
      type: 'string',
      enum:
        kind === 'vuln'
          ? ['severity:asc', 'severity:desc']
          : kind === 'sbom'
            ? ['name:asc', 'name:desc', 'ecosystem:asc', 'ecosystem:desc']
            : ['ruleId:asc', 'ruleId:desc', 'line:asc', 'line:desc'],
    },
  ),
];

function buildPaths(baseContract) {
  const baseScanList = structuredClone(baseContract.paths['/api/v1/browser/scans'].get);
  baseScanList.tags = ['Сканы образов'];
  baseScanList.summary = 'Список сохранённых сканов';
  baseScanList.description =
    'Возвращает сканы текущего аккаунта, сначала новые по порядку создания. Первая страница фиксирует верхнюю границу для последующих страниц. ' +
    'Ответ содержит scans и nextCursor; передавайте nextCursor без изменений (однократно query-кодируя) для следующей страницы.';

  const baseResetStatus = structuredClone(
    baseContract.paths['/api/v1/auth/password-reset/status'].get,
  );
  baseResetStatus.tags = ['Авторизация и аккаунт'];
  baseResetStatus.summary = 'Доступность восстановления пароля';
  baseResetStatus.description =
    'Публичное чтение готовности сервиса восстановления пароля. Не проверяет существование аккаунта и не отправляет письмо.';

  const paths = {
    '/api/v1/auth/register': {
      post: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'registerAccount',
        summary: 'Регистрация аккаунта',
        description:
          'Создаёт аккаунт и устанавливает HttpOnly-cookie demo_session (SameSite=Lax, Path=/, Max-Age 7 дней, Secure на HTTPS). ' +
          'Требует точный Origin = AUTH_ORIGIN, Content-Type application/json и Content-Length не более 3 КиБ. Email нормализуется (trim и нижний регистр), пароль — 12–128 байт. ' +
          'Ответ 201 содержит созданного пользователя; при отказе хранилища или политике регистрации — 409 REGISTRATION_UNAVAILABLE.',
        security: publicSecurity,
        parameters: [originParameter()],
        requestBody: {
          required: true,
          content: jsonContent(ref('Credentials')),
        },
        responses: {
          201: {
            ...response('Аккаунт создан, сессия установлена.', ref('User')),
            headers: {
              ...noStoreHeaders,
              'Set-Cookie': {
                description: 'HttpOnly cookie demo_session с новым токеном сессии.',
                schema: { type: 'string' },
              },
            },
          },
          400: errorResponse('Некорректные email или пароль (INVALID_INPUT).'),
          403: errorResponse('Origin не совпадает с AUTH_ORIGIN (INVALID_ORIGIN).'),
          409: errorResponse('Регистрация недоступна (REGISTRATION_UNAVAILABLE).'),
          415: errorResponse('Недопустимый Content-Type или размер тела (INVALID_CONTENT_TYPE).'),
          429: errorResponse('Превышен лимит попыток (RATE_LIMITED).'),
          503: errorResponse('Сервис авторизации недоступен (AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'loginAccount',
        summary: 'Вход в аккаунт',
        description:
          'Проверяет email и пароль и устанавливает HttpOnly-cookie demo_session. Требует точный Origin = AUTH_ORIGIN и JSON-тело до 3 КиБ. ' +
          'Используется ограничение частоты попыток.',
        security: publicSecurity,
        parameters: [originParameter()],
        requestBody: { required: true, content: jsonContent(ref('Credentials')) },
        responses: {
          200: {
            ...response('Аутентификация успешна, сессия установлена.', ref('User')),
            headers: {
              ...noStoreHeaders,
              'Set-Cookie': {
                description: 'HttpOnly cookie demo_session с новым токеном сессии.',
                schema: { type: 'string' },
              },
            },
          },
          400: errorResponse('Некорректные email или пароль (INVALID_INPUT).'),
          401: errorResponse('Неверные учётные данные (INVALID_CREDENTIALS).'),
          403: errorResponse('Origin не совпадает с AUTH_ORIGIN (INVALID_ORIGIN).'),
          415: errorResponse('Недопустимый Content-Type или размер тела (INVALID_CONTENT_TYPE).'),
          429: errorResponse('Превышен лимит попыток (RATE_LIMITED).'),
          503: errorResponse('Сервис авторизации недоступен (AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/auth/logout': {
      post: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'logoutAccount',
        summary: 'Выход из аккаунта',
        description:
          'Отзывает текущую сессию (если cookie передана) и очищает cookie demo_session. Требует точный Origin = AUTH_ORIGIN и Content-Type application/json; ' +
          'клиент обязан передать Content-Length (допустимо 0) и не использовать chunked-тело. Возвращает 204 без тела.',
        security: optionalCookieSecurity,
        parameters: [originParameter()],
        requestBody: {
          required: false,
          content: jsonContent(emptyObjectSchema),
        },
        responses: {
          204: noContentResponse('Сессия завершена, cookie очищена.'),
          400: errorResponse('Некорректный запрос.'),
          403: errorResponse('Origin не совпадает с AUTH_ORIGIN (INVALID_ORIGIN).'),
          415: errorResponse('Ожидается application/json и корректный Content-Length (INVALID_CONTENT_TYPE).'),
          503: errorResponse('Сервис авторизации недоступен (AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'getCurrentAccount',
        summary: 'Текущий аккаунт',
        description:
          'Возвращает пользователя, связанного с cookie demo_session. Query-параметры и тело не допускаются. Authorization-заголовок не используется.',
        security: cookieSecurity,
        responses: {
          200: response('Текущий пользователь.', ref('User')),
          400: errorResponse('Переданы query-параметры или некорректное тело (INVALID_INPUT).'),
          401: errorResponse('Сессия отсутствует или недействительна (UNAUTHORIZED).'),
          405: errorResponse('Метод не разрешён (nginx).'),
          503: errorResponse('Хранилище аккаунтов недоступно (AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/auth/ai-usage': {
      get: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'getAccountAiUsage',
        summary: 'Использование ИИ-лимитов аккаунта',
        description:
          'Возвращает суммарный пожизненный бюджет ИИ текущего аккаунта или признак недоступности хранилища квот. ' +
          'Использует только cookie demo_session; query-строка запрещена.',
        security: cookieSecurity,
        responses: {
          200: response('Сводка использования ИИ-лимитов аккаунта.', ref('AccountLlmUsage')),
          400: errorResponse('Передана query-строка (INVALID_INPUT).'),
          401: errorResponse('Сессия отсутствует или недействительна (UNAUTHORIZED).'),
          405: errorResponse('Метод не разрешён (nginx).'),
          503: errorResponse('Сервис авторизации недоступен (AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/auth/report-preferences': {
      get: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'getReportPreferences',
        summary: 'Настройки отчётов',
        description:
          'Читает сохранённые настройки языка и автоматической сводки отчётов. Точный путь без query-строки. Возвращает значения по умолчанию, если настройки ещё не сохранялись.',
        security: cookieSecurity,
        responses: {
          200: response('Настройки отчётов.', ref('ReportPreferences')),
          400: errorResponse('Переданы query-параметры или тело (INVALID_INPUT).'),
          401: errorResponse('Сессия отсутствует или недействительна (UNAUTHORIZED).'),
          503: errorResponse('Сервис авторизации недоступен (AUTH_UNAVAILABLE).'),
        },
      },
      put: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'putReportPreferences',
        summary: 'Сохранить настройки отчётов',
        description:
          'Полностью заменяет настройки языка и автоматической сводки. Тело должно содержать ровно subject, language, autoSummary и revision; ' +
          'subject обязан совпадать с текущим аккаунтом, revision — с константой report-automation-v4-remediation. Требует точный Origin = AUTH_ORIGIN.',
        security: cookieSecurity,
        parameters: [originParameter()],
        requestBody: { required: true, content: jsonContent(ref('ReportPreferencesInput')) },
        responses: {
          200: response('Сохранённые настройки отчётов.', ref('ReportPreferences')),
          400: errorResponse('Некорректные поля или revision (INVALID_INPUT).'),
          401: errorResponse('Сессия отсутствует или недействительна (UNAUTHORIZED).'),
          403: errorResponse('Origin не совпал (INVALID_ORIGIN) или subject не равен текущему аккаунту (SUBJECT_MISMATCH).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          503: errorResponse('Сервис авторизации недоступен (AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/auth/chat-consent': {
      get: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'getChatConsent',
        summary: 'Согласие на ИИ-чат',
        description:
          'Читает сохранённое согласие аккаунта на отправку данных в ИИ-чат: policyVersion и revision (или null). ' +
          'Заголовок X-Chat-Consent-Source (docker/github) может уточнять источник действующей политики.',
        security: cookieSecurity,
        responses: {
          200: {
            ...response('Текущее согласие на ИИ-чат.', ref('ChatConsent')),
            headers: {
              ...noStoreHeaders,
              'X-Chat-Consent-Source': {
                description: 'Необязательный источник действующей политики: docker или github.',
                schema: { type: 'string', enum: ['docker', 'github'] },
              },
            },
          },
          400: errorResponse('Переданы query-параметры, тело или Content-Length не равен 0 (INVALID_INPUT).'),
          401: errorResponse('Сессия отсутствует или недействительна (UNAUTHORIZED).'),
          503: errorResponse('Сервис авторизации недоступен (AUTH_UNAVAILABLE).'),
        },
      },
      put: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'putChatConsent',
        summary: 'Сохранить согласие на ИИ-чат',
        description:
          'Записывает согласие с оптимистической блокировкой по revision: передайте null или текущий revision из GET. ' +
          'policyVersion — null или 64 hex-символа; revision — null или 32 hex-символа. При изменении revision другим запросом возвращается 409 CHAT_CONSENT_CHANGED.',
        security: cookieSecurity,
        parameters: [originParameter()],
        requestBody: { required: true, content: jsonContent(ref('ChatConsentInput')) },
        responses: {
          200: {
            ...response('Сохранённое согласие с новым revision.', ref('ChatConsent')),
            headers: {
              ...noStoreHeaders,
              'X-Chat-Consent-Source': {
                description: 'Необязательный источник действующей политики: docker или github.',
                schema: { type: 'string', enum: ['docker', 'github'] },
              },
            },
          },
          400: errorResponse('Некорректные поля (INVALID_INPUT).'),
          401: errorResponse('Сессия отсутствует или недействительна (UNAUTHORIZED).'),
          403: errorResponse('Origin не совпал (INVALID_ORIGIN) или subject не равен текущему аккаунту (SUBJECT_MISMATCH).'),
          409: errorResponse('Revision уже изменился (CHAT_CONSENT_CHANGED).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          503: errorResponse('Сервис авторизации недоступен (AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/auth/change-password': {
      post: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'changePassword',
        summary: 'Сменить пароль',
        description:
          'Проверяет текущий и устанавливает новый пароль (12–128 байт), затем очищает cookie. Требует точный Origin = AUTH_ORIGIN. Возвращает 204.',
        security: cookieSecurity,
        parameters: [originParameter()],
        requestBody: { required: true, content: jsonContent(ref('ChangePasswordRequest')) },
        responses: {
          204: noContentResponse('Пароль изменён, cookie очищена.'),
          400: errorResponse('Некорректный пароль (INVALID_INPUT).'),
          401: errorResponse('Сессия отсутствует (UNAUTHORIZED) или неверный текущий пароль (INVALID_CREDENTIALS).'),
          403: errorResponse('Origin не совпал с AUTH_ORIGIN (INVALID_ORIGIN).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          429: errorResponse('Превышен лимит попыток (RATE_LIMITED).'),
          503: errorResponse('Сервис авторизации недоступен (AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/auth/revoke-all': {
      post: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'revokeAllSessions',
        summary: 'Отозвать все сессии',
        description:
          'Проверяет текущий пароль и отзывает все сессии аккаунта, затем очищает cookie. Требует точный Origin = AUTH_ORIGIN. Возвращает 204.',
        security: cookieSecurity,
        parameters: [originParameter()],
        requestBody: { required: true, content: jsonContent(ref('RevokeAllRequest')) },
        responses: {
          204: noContentResponse('Все сессии отозваны, cookie очищена.'),
          400: errorResponse('Некорректный пароль (INVALID_INPUT).'),
          401: errorResponse('Сессия отсутствует (UNAUTHORIZED) или неверный пароль (INVALID_CREDENTIALS).'),
          403: errorResponse('Origin не совпал с AUTH_ORIGIN (INVALID_ORIGIN).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          429: errorResponse('Превышен лимит попыток (RATE_LIMITED).'),
          503: errorResponse('Сервис авторизации недоступен (AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/auth/password-reset/status': {
      get: baseResetStatus,
    },
    '/api/v1/auth/password-reset/request': {
      post: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'requestPasswordReset',
        summary: 'Запросить восстановление пароля',
        description:
          'Принимает запрос восстановления для email и всегда отвечает 202 {status:"accepted"} при успешном принятии — без подтверждения существования аккаунта или доставки письма. ' +
          'Требует точный Origin = AUTH_ORIGIN. Сервис может быть недоступен (503 PASSWORD_RESET_UNAVAILABLE / PASSWORD_RESET_BUSY).',
        security: publicSecurity,
        parameters: [originParameter()],
        requestBody: { required: true, content: jsonContent(ref('PasswordResetRequest')) },
        responses: {
          202: response('Запрос принят к обработке.', ref('PasswordResetAccepted')),
          400: errorResponse('Некорректный email (INVALID_INPUT).'),
          403: errorResponse('Origin не совпал с AUTH_ORIGIN (INVALID_ORIGIN).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          429: errorResponse('Превышен лимит попыток (RATE_LIMITED).'),
          503: errorResponse('Восстановление пароля недоступно или занято (PASSWORD_RESET_UNAVAILABLE / PASSWORD_RESET_BUSY / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/auth/password-reset/confirm': {
      post: {
        tags: ['Авторизация и аккаунт'],
        operationId: 'confirmPasswordReset',
        summary: 'Подтвердить восстановление пароля',
        description:
          'Устанавливает новый пароль по одноразовому токену (43 символа base64url) и очищает cookie. Требует точный Origin = AUTH_ORIGIN. Возвращает 204.',
        security: publicSecurity,
        parameters: [originParameter()],
        requestBody: { required: true, content: jsonContent(ref('PasswordResetConfirmRequest')) },
        responses: {
          204: noContentResponse('Пароль изменён, cookie очищена.'),
          400: errorResponse('Некорректный ввод (INVALID_INPUT) или токен недействителен (INVALID_RESET_TOKEN).'),
          403: errorResponse('Origin не совпал с AUTH_ORIGIN (INVALID_ORIGIN).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          429: errorResponse('Превышен лимит попыток (RATE_LIMITED).'),
          503: errorResponse('Восстановление пароля недоступно (PASSWORD_RESET_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/images': {
      get: {
        tags: ['Сканы образов'],
        operationId: 'searchPublicImages',
        summary: 'Поиск образов в Docker Hub',
        description:
          'Ищет репозитории или теги Docker Hub с ограниченным бюджетом запросов и курсорной сессией. ' +
          'Для нового поиска обязательны q и generation (случайный идентификатор поколения поиска). Для продолжения передайте q, generation и nextCursor из предыдущей страницы. ' +
          'При указании repository выполняется поиск тегов указанного репозитория (q содержит имя тега). Результат носит рекомендательный характер: допуск к сканированию проверяется отдельно.',
        security: cookieSecurity,
        parameters: [
          queryParameter(
            'q',
            'Поисковая строка: 2–64 символа из [a-zA-Z0-9_./: -], без ://, // и ... Либо имя тега 1–64 символов [a-zA-Z0-9_.-] при заданном repository.',
            { type: 'string', minLength: 2, maxLength: 64 },
            true,
          ),
          queryParameter(
            'generation',
            'Идентификатор поколения поиска: 1–64 символа [a-zA-Z0-9_-]. Должен быть одинаковым для всех страниц одного поиска.',
            { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,64}$' },
            true,
          ),
          queryParameter(
            'cursor',
            'Непрозрачный курсор nextCursor из предыдущего ответа: 48 hex-символов. Сессия живёт 300 секунд бездействия и привязана к аккаунту, запросу и поколению.',
            { type: 'string', pattern: '^[a-f0-9]{48}$' },
          ),
          queryParameter(
            'repository',
            'Необязательный репозиторий Docker Hub для поиска тегов (например library/alpine).',
            { type: 'string', maxLength: 64 },
          ),
        ],
        responses: {
          200: response('Страница рекомендаций образов.', ref('ImageSearchPage')),
          400: errorResponse('Некорректные q, generation, cursor или repository (INVALID_IMAGE_SEARCH).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Браузерный доступ запрещён (SCAN_ACCESS_DISABLED / SCAN_ACCESS_DENIED / INVALID_BROWSER_REQUEST).'),
          410: errorResponse('Сессия поиска истекла или не совпадает с параметрами (IMAGE_SEARCH_EXPIRED).'),
          429: errorResponse('Превышен лимит или занятость поиска (IMAGE_SEARCH_RATE_LIMITED / IMAGE_SEARCH_BUSY / IMAGE_SEARCH_CAPACITY / IMAGE_SEARCH_EXHAUSTED).'),
          503: errorResponse('Docker Hub или сервис недоступен (IMAGE_SEARCH_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/images/eligibility': {
      post: {
        tags: ['Сканы образов'],
        operationId: 'checkImageEligibility',
        summary: 'Проверить допустимость образа к сканированию',
        description:
          'Проверяет каноническую ссылку публичного образа Docker Hub (registry-1.docker.io/<repo>:<tag|@sha256:...>) и набор проверок без создания скана. ' +
          'Требует cookie demo_session, точный Origin и JSON-тело до 1 КиБ. Возвращает eligible, причину, профиль и допустимые наборы проверок; может вернуть Retry-After при 429.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders(),
        requestBody: { required: true, content: jsonContent(ref('ImageEligibilityRequest')) },
        responses: {
          200: response('Результат проверки допустимости.', ref('ImageEligibilityResult')),
          400: errorResponse('Некорректный запрос (INVALID_SCAN_REQUEST).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin или доступ запрещены (INVALID_ORIGIN / SCAN_ACCESS_DISABLED / INVALID_BROWSER_REQUEST).'),
          415: errorResponse('Ожидается application/json и Content-Length до 1024 байт (INVALID_CONTENT_TYPE).'),
          429: errorResponse('Лимит частоты или занятость проверки (IMAGE_SEARCH_RATE_LIMITED / IMAGE_SEARCH_CAPACITY) с retryAfterSeconds.'),
          503: errorResponse('Сканер или хранилище недоступны (AUTH_UNAVAILABLE / SCANNER_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans': {
      get: baseScanList,
      post: {
        tags: ['Сканы образов'],
        operationId: 'createImageScan',
        summary: 'Запустить скан публичного образа',
        description:
          'Создаёт задачу сканирования публичного образа Docker Hub (linux/amd64). Тело должно содержать ровно imageReference, checks, scope:"image", idempotencyKey. ' +
          'checks — непустой список до 4 уникальных проверок в строгом порядке secret, sbom, vuln, config. Повтор с тем же idempotencyKey и тем же запросом возвращает тот же scanId; изменение параметров при том же ключе — 409 IDEMPOTENCY_CONFLICT. ' +
          'Требует cookie, точный Origin и JSON до 1 КиБ. Возвращает 202 {scanId}.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders(),
        requestBody: { required: true, content: jsonContent(ref('ImageScanRequest')) },
        responses: {
          202: {
            ...response('Задача принята в очередь.', ref('ScanReceipt')),
            headers: {
              ...noStoreHeaders,
              'Retry-After': {
                description: 'Секунды до повторной попытки при временном лимите.',
                schema: { type: 'integer', minimum: 0 },
              },
            },
          },
          400: errorResponse('Некорректный запрос (INVALID_SCAN_REQUEST) или неподдерживаемый образ/набор проверок (UNSUPPORTED_SCAN).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin или доступ запрещены (INVALID_ORIGIN / SCAN_ACCESS_DISABLED / INVALID_BROWSER_REQUEST).'),
          409: errorResponse('Тот же idempotencyKey использован с другим запросом (IDEMPOTENCY_CONFLICT).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          429: errorResponse('Лимит активных/минутных задач (SCAN_CAPACITY) с retryAfterSeconds.'),
          503: errorResponse('Сканер, база уязвимостей или хранилище недоступны (SCANNER_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}': {
      get: {
        tags: ['Сканы образов'],
        operationId: 'getImageScanStatus',
        summary: 'Статус скана образа',
        description:
          'Возвращает состояние задачи, список проверок, прогресс и агрегированные результаты по проверкам. ' +
          'Для публичного профиля может присутствовать profile:"public-hub-amd64-v1" и identifierCounts. Доступ только владельцу.',
        security: cookieSecurity,
        parameters: [scanIdPath()],
        responses: {
          200: response('Снимок статуса скана.', ref('ScanStatus')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён (SCAN_ACCESS_DENIED и др.).'),
          404: errorResponse('Скан не найден или недоступен владельцу.'),
          503: errorResponse('Хранилище сканов недоступно (SCANNER_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/cancel': {
      post: {
        tags: ['Сканы образов'],
        operationId: 'cancelImageScan',
        summary: 'Отменить скан образа',
        description:
          'Отменяет незавершённый скан владельца. Тело должно быть пустым JSON-объектом {}, требуется точный Origin. Возвращает 200 {scanId, state:"cancelled"}; для терминального скана — 409 SCAN_TERMINAL.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders([scanIdPath()]),
        requestBody: { required: true, content: jsonContent(emptyObjectSchema) },
        responses: {
          200: response('Скан отменён.', ref('ScanCancelReceipt')),
          400: errorResponse('Тело не пустой объект (INVALID_CANCEL_REQUEST).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin или доступ запрещены (INVALID_ORIGIN / SCAN_ACCESS_DENIED).'),
          404: errorResponse('Скан не найден.'),
          409: errorResponse('Скан уже завершён (SCAN_TERMINAL).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          503: errorResponse('Хранилище или сессия недоступны.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/events': {
      get: {
        tags: ['Сканы образов'],
        operationId: 'streamImageScanEvents',
        summary: 'Поток событий скана (SSE)',
        description:
          'Открывает Server-Sent Events поток прогресса скана. Формат кадров: id: <номер>, event: scan, data: {"scanId","state","percent":null}. ' +
          'При переподключении передайте Last-Event-ID для продолжения с последнего события. Каждые 15 секунд отправляется комментарий-сердцебиение; поток закрывается при терминальном состоянии или через 120 секунд. Требуется nginx/Caddy без буферизации.',
        security: cookieSecurity,
        parameters: [
          scanIdPath(),
          headerParameter(
            'Last-Event-ID',
            'Необязательный идентификатор последнего полученного события (неотрицательное целое).',
            { type: 'string', pattern: '^(0|[1-9]\\d{0,15})$' },
            false,
          ),
        ],
        responses: {
          200: {
            description: 'Поток Server-Sent Events.',
            headers: {
              ...noStoreHeaders,
              'Content-Type': {
                description: 'text/event-stream; charset=utf-8',
                schema: { type: 'string' },
              },
              'X-Accel-Buffering': { schema: { type: 'string', enum: ['no'] } },
            },
            content: {
              'text/event-stream': {
                schema: {
                  type: 'string',
                  description: 'SSE-поток с событиями event: scan и data JSON.',
                },
              },
            },
          },
          400: errorResponse('Некорректный Last-Event-ID (INVALID_EVENT_ID).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          429: errorResponse('Превышен лимит активных потоков (SCAN_STREAM_CAPACITY).'),
          503: errorResponse('Хранилище недоступно (SCANNER_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/results': {
      get: {
        tags: ['Сканы образов'],
        operationId: 'getImageSecretReport',
        summary: 'Находки секретов',
        description:
          'Возвращает результаты проверки secret: находки и покрытие проверки. Поддерживаются legacy-пагинация cursor/limit и режим view=report-v1 с фильтрацией и стабильным курсором, ' +
          'привязанным к параметрам запроса и снимку отчёта. При смене фильтров или данных курсор отклоняется (409 REPORT_CURSOR_STALE).',
        security: cookieSecurity,
        parameters: [scanIdPath(), ...reportViewParameters('secret', [
          queryParameter('ruleId', 'Фильтр по идентификатору правила (1–80 символов [A-Za-z0-9._-]).', { type: 'string', pattern: '^[A-Za-z0-9._-]{1,80}$' }),
          queryParameter('linePresence', 'Фильтр по наличию номера строки у находки.', { type: 'string', enum: ['known', 'unknown'] }),
        ])],
        responses: {
          200: response('Отчёт по секретам.', ref('SecretReport')),
          400: errorResponse('Некорректный запрос или курсор (INVALID_REPORT_QUERY / INVALID_PAGINATION / REPORT_CURSOR_QUERY_MISMATCH).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан или отчёт не найдены.'),
          409: errorResponse('Снимок отчёта изменился с момента выдачи курсора (REPORT_CURSOR_STALE).'),
          503: errorResponse('Хранилище недоступно.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/sbom': {
      get: {
        tags: ['Сканы образов'],
        operationId: 'getImageSbomReport',
        summary: 'Состав пакетов (SBOM)',
        description:
          'Возвращает компоненты SBOM образа. Поддерживаются legacy-режим (cursor/limit) и view=report-v1 с фильтрами ecosystem/name, сортировкой и стабильным курсором. ' +
          'Допустимые экосистемы: apk, deb, rpm, npm, pypi, gem, gomod, cargo, maven, composer, nuget.',
        security: cookieSecurity,
        parameters: [scanIdPath(), ...reportViewParameters('sbom', [
          queryParameter('ecosystem', 'Фильтр по экосистеме пакета.', { type: 'string', enum: ['apk', 'deb', 'rpm', 'npm', 'pypi', 'gem', 'gomod', 'cargo', 'maven', 'composer', 'nuget'] }),
          queryParameter('name', 'Фильтр по подстроке имени пакета (1–128 символов [A-Za-z0-9@._+:/\\-]).', { type: 'string', pattern: '^[A-Za-z0-9@._+:/\\-]{1,128}$' }),
        ])],
        responses: {
          200: response('Отчёт SBOM.', ref('SbomReport')),
          400: errorResponse('Некорректный запрос или курсор (INVALID_REPORT_QUERY / INVALID_PAGINATION / REPORT_CURSOR_QUERY_MISMATCH).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан или SBOM не найдены.'),
          409: errorResponse('Курсор устарел (REPORT_CURSOR_STALE).'),
          503: errorResponse('Хранилище недоступно.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/sbom/dependencies': {
      get: {
        tags: ['Сканы образов'],
        operationId: 'getImageSbomDependencies',
        summary: 'Граф зависимостей SBOM',
        description:
          'Возвращает компоненты SBOM и граф зависимостей (version:1, edges — пары индексов). Индексы ссылаются на исходный порядок компонентов, а не на страницу отчёта. ' +
          'Если SBOM ещё не проверен или граф отсутствует, возвращается outcome:"unavailable" с reason (SBOM_NOT_CHECKED / NO_GRAPH).',
        security: cookieSecurity,
        parameters: [scanIdPath()],
        responses: {
          200: response('Граф зависимостей или причина его отсутствия.', ref('SbomDependenciesResponse')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          503: errorResponse('Хранилище недоступно.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/vuln': {
      get: {
        tags: ['Сканы образов'],
        operationId: 'getImageVulnerabilityReport',
        summary: 'Уязвимости образа',
        description:
          'Возвращает отчёт об уязвимостях. Поддерживаются legacy-режим (cursor/limit) и view=report-v1 с фильтром severity (CSV-список UNKNOWN,LOW,MEDIUM,HIGH,CRITICAL), ' +
          'сортировкой severity:asc/desc и стабильным курсором. Для публичного профиля могут присутствовать profile и identifierCounts.',
        security: cookieSecurity,
        parameters: [scanIdPath(), ...reportViewParameters('vuln', [
          queryParameter('severity', 'CSV-список уровней без повторов: UNKNOWN,LOW,MEDIUM,HIGH,CRITICAL.', { type: 'string' }),
        ])],
        responses: {
          200: response('Отчёт об уязвимостях.', ref('VulnReport')),
          400: errorResponse('Некорректный запрос или курсор (INVALID_REPORT_QUERY / INVALID_PAGINATION / REPORT_CURSOR_QUERY_MISMATCH).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан или отчёт не найдены.'),
          409: errorResponse('Курсор устарел (REPORT_CURSOR_STALE).'),
          503: errorResponse('Хранилище недоступно.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/vuln/{findingId}/review': {
      get: {
        tags: ['Сканы образов'],
        operationId: 'getFindingReview',
        summary: 'Ревью уязвимости (чтение)',
        description:
          'Читает историю ревью конкретной уязвимости (findingId формата vuln-<64 hex>) по закреплённому снимку отчёта: текущий revision, состояние unreviewed/current/due и историю решений. ' +
          'Доступно только для завершённого скана с включённым журналом ревью. Создание ревью (POST) через публичный ingress не опубликовано.',
        security: cookieSecurity,
        parameters: [scanIdPath(), paramRef('ReviewFindingId')],
        responses: {
          200: response('Текущее состояние ревью находки.', ref('FindingReview')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан или находка не найдены.'),
          503: errorResponse('Журнал ревью недоступен (ANALYST_REVIEW_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/archive-scans': {
      post: {
        tags: ['Архивные сканы'],
        operationId: 'uploadArchiveScan',
        summary: 'Загрузить Docker-архив на проверку',
        description:
          'Принимает один length-delimited multipart/form-data запрос с образом (image.tar) и обязательным полем imageReference. ' +
          'Необязательные файлы: dockerfile (Dockerfile, до 128 КиБ) и signature (image.sig, до 16 КиБ). Размер всего тела до 257 МиБ, архив до 256 МиБ. ' +
          'Не допускаются chunked-передача, Content-Encoding и query-строка. Требуются cookie, точный Origin, X-Archive-Subject = id текущего пользователя и один запрос за раз. Возвращает 202 {scanId}.',
        security: cookieSecurity,
        parameters: [originParameter(), archiveSubjectParameter()],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                additionalProperties: false,
                required: ['imageReference', 'archive'],
                properties: {
                  imageReference: {
                    type: 'string',
                    minLength: 1,
                    maxLength: 512,
                    pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:/@-]*$',
                    description: 'Отображаемая метка образа, например registry.example/app:1.0.',
                  },
                  archive: {
                    type: 'string',
                    format: 'binary',
                    description: 'Файл image.tar (Docker save архив), до 256 МиБ.',
                  },
                  dockerfile: {
                    type: 'string',
                    format: 'binary',
                    description: 'Необязательный Dockerfile, до 128 КиБ.',
                  },
                  signature: {
                    type: 'string',
                    format: 'binary',
                    description: 'Необязательная подпись image.sig, до 16 КиБ.',
                  },
                },
              },
              encoding: {
                archive: { contentType: 'application/x-tar' },
                dockerfile: { contentType: 'text/plain' },
                signature: { contentType: 'application/octet-stream' },
              },
            },
          },
        },
        responses: {
          202: response('Архив принят в обработку.', ref('ScanReceipt')),
          400: errorResponse('Некорректный multipart/архив/метка (INVALID_ARCHIVE / INVALID_IMAGE_REFERENCE).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin, доступ или X-Archive-Subject не совпал с сессией (INVALID_ORIGIN / SCAN_ACCESS_DENIED / SCAN_ACCESS_DISABLED).'),
          413: errorResponse('Архив или тело превышают лимит (ARCHIVE_TOO_LARGE).'),
          429: errorResponse('Уже выполняется другая архивная проверка (ARCHIVE_BUSY).'),
          503: errorResponse('Сервис архивов недоступен (ARCHIVE_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
      get: {
        tags: ['Архивные сканы'],
        operationId: 'listArchiveScans',
        summary: 'Список архивных сканов',
        description:
          'Возвращает последние до 50 архивных сканов текущего пользователя в порядке убывания времени создания. ' +
          'Требуется cookie demo_session и заголовок X-Archive-Subject, равный id текущего пользователя.',
        security: cookieSecurity,
        parameters: [archiveSubjectParameter()],
        responses: {
          200: response('Список архивных сканов.', ref('ArchiveList')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён или X-Archive-Subject не совпал (SCAN_ACCESS_DENIED).'),
          503: errorResponse('Сервис архивов недоступен (ARCHIVE_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/archive-scans/{scanId}': {
      get: {
        tags: ['Архивные сканы'],
        operationId: 'getArchiveScan',
        summary: 'Детали архивного скана',
        description:
          'Возвращает строку архивного скана, а также отчёт (при завершении) или код ошибки. Требуются cookie и X-Archive-Subject = id пользователя.',
        security: cookieSecurity,
        parameters: [archiveSubjectParameter(), scanIdV4Path()],
        responses: {
          200: response('Детали архивного скана.', ref('ArchiveJob')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён или X-Archive-Subject не совпал (SCAN_ACCESS_DENIED).'),
          404: errorResponse('Архивный скан не найден (SCAN_NOT_FOUND).'),
          503: errorResponse('Сервис архивов недоступен (ARCHIVE_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/archive-scans/{scanId}/cancel': {
      post: {
        tags: ['Архивные сканы'],
        operationId: 'cancelArchiveScan',
        summary: 'Отменить архивный скан',
        description:
          'Отменяет выполняющийся архивный скан. Требуются cookie, точный Origin, X-Archive-Subject = id пользователя и JSON-запрос (тело может быть пустым/{}). Возвращает 200 {state:"cancelled"}; если скан уже не running — 404.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders([archiveSubjectParameter(), scanIdV4Path()]),
        requestBody: { required: false, content: jsonContent(emptyObjectSchema) },
        responses: {
          200: response('Скан отменён.', ref('CancelledState')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin, доступ или X-Archive-Subject запрещены (INVALID_ORIGIN / SCAN_ACCESS_DENIED).'),
          404: errorResponse('Архивный скан не найден или уже не выполняется (SCAN_NOT_FOUND).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          503: errorResponse('Сервис архивов недоступен (ARCHIVE_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scan-history': {
      get: {
        tags: ['История сканов'],
        operationId: 'listScanHistory',
        summary: 'Единая история сканов',
        description:
          'Возвращает единую историю сканов образов и GitHub-сканов текущего аккаунта (до 25 записей на страницу), отсортированную по первому событию скана (новые первыми). ' +
          'Поддерживает фильтры source, state, полнотекстовый поиск q по цели и курсор nextCursor. Разрешены только перечисленные query-параметры.',
        security: cookieSecurity,
        parameters: [
          queryParameter('source', 'Источник сканов.', { type: 'string', enum: ['all', 'image', 'github'], default: 'all' }),
          queryParameter('state', 'Фильтр по состоянию скана.', { type: 'string', enum: ['queued', 'running', 'completed', 'partial', 'failed', 'cancelled'] }),
          queryParameter('q', 'Поиск по цели скана: до 256 байт UTF-8, без управляющих символов.', { type: 'string', maxLength: 256 }),
          queryParameter('cursor', 'Непрозрачный курсор следующей страницы (base64url, до 106 символов).', { type: 'string', pattern: '^[A-Za-z0-9_-]{1,106}$' }),
        ],
        responses: {
          200: response('Страница объединённой истории сканов.', ref('ScanHistoryPage')),
          400: errorResponse('Недопустимые параметры или курсор (INVALID_SCAN_HISTORY_QUERY / INVALID_PAGINATION).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          503: errorResponse('Хранилище истории недоступно (SCAN_HISTORY_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/github-scans': {
      post: {
        tags: ['GitHub-сканы'],
        operationId: 'createGitHubScan',
        summary: 'Запустить скан GitHub-коммита',
        description:
          'Ставит в очередь проверку исходного кода по точному URL коммита GitHub. Тело должно содержать ровно commitUrl, authorized:true и idempotencyKey (UUID). ' +
          'URL должен иметь вид https://github.com/<owner>/<repo>/commit/<40 hex>. Требует cookie, точный Origin и JSON до 1 КиБ. При лимите вернёт 429 с X-Scan-Limit и Retry-After.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders(),
        requestBody: { required: true, content: jsonContent(ref('GitHubScanCreateRequest')) },
        responses: {
          202: {
            ...response('GitHub-скан принят в очередь.', ref('ScanReceipt')),
            headers: {
              ...noStoreHeaders,
              'Retry-After': {
                description: 'Секунды до повторной попытки.',
                schema: { type: 'integer', minimum: 0 },
              },
              'X-Scan-Limit': {
                description: 'Причина ограничения допуска (account-minute / account-active / github-active / capacity).',
                schema: { type: 'string' },
              },
            },
          },
          400: errorResponse('Некорректный URL, ключ или поля (INVALID_GITHUB_SCAN).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin или доступ запрещены.'),
          409: errorResponse('Idempotency-ключ использован с другим запросом (IDEMPOTENCY_CONFLICT).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          429: errorResponse('Лимит одновременных/минутных GitHub-сканов (GITHUB_SCAN_CAPACITY).'),
          503: errorResponse('Хранилище или сервис недоступны (GITHUB_SCAN_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
      get: {
        tags: ['GitHub-сканы'],
        operationId: 'listGitHubScans',
        summary: 'Список GitHub-сканов',
        description:
          'Возвращает страницу GitHub-сканов текущего аккаунта (до 25 записей), новые первыми. Поддерживается только query-параметр cursor.',
        security: cookieSecurity,
        parameters: [
          queryParameter('cursor', 'Курсор следующей страницы из nextCursor.', { type: 'string', pattern: '^[1-9][0-9]{0,14}:[1-9][0-9]{0,14}$' }),
        ],
        responses: {
          200: response('Страница GitHub-сканов.', ref('GitHubScanListPage')),
          400: errorResponse('Недопустимый курсор или лишние параметры (INVALID_PAGINATION).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          503: errorResponse('Хранилище недоступно (GITHUB_SCAN_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/github-scans/{scanId}': {
      get: {
        tags: ['GitHub-сканы'],
        operationId: 'getGitHubScan',
        summary: 'Детали GitHub-скана',
        description:
          'Возвращает состояние GitHub-скана, стадию выполнения (download/inspection/analysis/saving) и итоговый отчёт либо код ошибки. Доступ только владельцу.',
        security: cookieSecurity,
        parameters: [scanIdV4Path()],
        responses: {
          200: response('Детали GitHub-скана.', ref('GitHubScan')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('GitHub-скан не найден (SCAN_NOT_FOUND).'),
          503: errorResponse('Хранилище недоступно.'),
        },
      },
    },
    '/api/v1/browser/github-scans/{scanId}/cancel': {
      post: {
        tags: ['GitHub-сканы'],
        operationId: 'cancelGitHubScan',
        summary: 'Отменить GitHub-скан',
        description:
          'Отменяет незавершённый GitHub-скан. Тело должно быть пустым JSON-объектом {}, требуется точный Origin. Возвращает 200 {state:"cancelled"}.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders([scanIdV4Path()]),
        requestBody: { required: true, content: jsonContent(emptyObjectSchema) },
        responses: {
          200: response('GitHub-скан отменён.', ref('CancelledState')),
          400: errorResponse('Тело не пустой объект (INVALID_GITHUB_SCAN).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin или доступ запрещены.'),
          404: errorResponse('GitHub-скан не найден (SCAN_NOT_FOUND).'),
          409: errorResponse('Скан уже завершён (SCAN_ALREADY_FINISHED).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          503: errorResponse('Хранилище недоступно (GITHUB_SCAN_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/github-scans/{scanId}/luna/{findingId}': {
      get: {
        tags: ['GitHub-сканы'],
        operationId: 'getGitHubLunaContext',
        summary: 'Контекст ИИ-разбора находки GitHub',
        description:
          'Возвращает сохранённое объяснение (если есть), оценку стоимости/остатка бюджета и статус допуска для выбранной находки GitHub-отчёта. ' +
          'findingId — advisory-N (N от 1 до 999) или advisory-all для полного отчёта. Содержит только метаданные, без обращения к провайдеру.',
        security: cookieSecurity,
        parameters: [scanIdV4Path(), paramRef('GithubFindingId')],
        responses: {
          200: response('Контекст разбора находки.', ref('GitHubLunaContext')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан или находка не найдены.'),
          503: errorResponse('Хранилище сводок недоступно (LLM_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
      post: {
        tags: ['GitHub-сканы'],
        operationId: 'explainGitHubFinding',
        summary: 'Сгенерировать ИИ-объяснение находки GitHub',
        description:
          'Генерирует (или возвращает уже сохранённое) объяснение выбранной находки GitHub-отчёта моделью gpt-6-luna. ' +
          'Тело должно содержать ровно reportVersion, consent:{accepted:true, policyVersion} и intent:"explicit"; для источника допустим только явный запуск. ' +
          'Требует cookie, точный Origin и JSON до 1 КиБ. Для advisory-all дополнительно возвращаются citations, findingCount и selection.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders([scanIdV4Path(), paramRef('GithubFindingId')]),
        requestBody: { required: true, content: jsonContent(ref('GitHubLunaSummaryRequest')) },
        responses: {
          200: response('Результат объяснения находки.', ref('GitHubLunaExplanation')),
          400: errorResponse('Некорректное тело (LLM_INVALID_REQUEST / INVALID_CONTENT_TYPE).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin или согласие запрещены (LLM_CONSENT_REQUIRED / INVALID_ORIGIN).'),
          404: errorResponse('Скан или находка не найдены.'),
          409: errorResponse('Отчёт или политика устарели (LLM_STALE_REPORT / LLM_STALE_POLICY).'),
          503: errorResponse('Провайдер, квота или хранилище недоступны (LLM_* / LLM_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/github-scans/{scanId}/llm/readiness': {
      get: {
        tags: ['GitHub-сканы'],
        operationId: 'getGitHubChatReadiness',
        summary: 'Готовность ИИ-чата по GitHub-скану',
        description:
          'Проверяет доступность владельца/отчёта и локальную готовность ИИ-провайдера, квот и хранилища истории без обращения к провайдеру. Возвращает binding и blockers.',
        security: cookieSecurity,
        parameters: [scanIdV4Path()],
        responses: {
          200: response('Готовность ИИ-чата для GitHub-отчёта.', ref('LlmReadiness')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          503: errorResponse('Сервис недоступен (LLM_UNAVAILABLE / AUTH_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/github-scans/{scanId}/llm/history': {
      get: {
        tags: ['GitHub-сканы'],
        operationId: 'getGitHubChatHistory',
        summary: 'История ИИ-чата по GitHub-скану',
        description:
          'Возвращает сохранённую историю чата (turns, decisions, pending) и текущие epoch/revision для GitHub-отчёта. Пассивное чтение не инициирует генерацию.',
        security: cookieSecurity,
        parameters: [scanIdV4Path()],
        responses: {
          200: response('История чата.', ref('ChatHistoryResponse')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          409: errorResponse('Снимок отчёта изменился (LLM_STALE_REPORT).'),
          503: errorResponse('Хранилище истории недоступно (LLM_HISTORY_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/github-scans/{scanId}/llm/chat/context': {
      get: {
        tags: ['GitHub-сканы'],
        operationId: 'getGitHubChatContext',
        summary: 'Контекст ИИ-чата по GitHub-скану',
        description:
          'Возвращает параметры чата: epoch/revision, enabled, policyVersion, disclosure, лимиты вопроса и признак ожидающего запроса. ' +
          'В публичной компоновке требует сохранённого согласия (requiresSavedConsent:true).',
        security: cookieSecurity,
        parameters: [scanIdV4Path()],
        responses: {
          200: response('Контекст чата.', ref('ChatContext')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          503: errorResponse('Сервис недоступен.'),
        },
      },
    },
    '/api/v1/browser/github-scans/{scanId}/llm/chat/usage': {
      get: {
        tags: ['GitHub-сканы'],
        operationId: 'getGitHubChatUsage',
        summary: 'Использование лимитов ИИ-чата (GitHub)',
        description: 'Возвращает снимок квот пользователя и скана для ИИ-чата по GitHub-отчёту либо признак недоступности.',
        security: cookieSecurity,
        parameters: [scanIdV4Path()],
        responses: {
          200: response('Использование квот чата.', ref('ChatUsage')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          503: errorResponse('Сервис недоступен.'),
        },
      },
    },
    '/api/v1/browser/github-scans/{scanId}/llm/history/decision': {
      post: {
        tags: ['GitHub-сканы'],
        operationId: 'appendGitHubChatDecision',
        summary: 'Зафиксировать решение пользователя (GitHub)',
        description:
          'Добавляет решение пользователя (kind:"user-decision") в историю чата с проверкой epoch/revision/reportVersion и списка findingIds. ' +
          'Требует cookie, точный Origin и JSON до 8 КиБ; возвращает обновлённую историю.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders([scanIdV4Path()]),
        requestBody: { required: true, content: jsonContent(ref('ChatDecisionRequest')) },
        responses: {
          200: response('Обновлённая история чата.', ref('ChatHistoryResponse')),
          400: errorResponse('Некорректное тело (LLM_INVALID_REQUEST).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin или доступ запрещены.'),
          404: errorResponse('Скан не найден.'),
          409: errorResponse('Конфликт версии/снимка (LLM_HISTORY_CONFLICT / LLM_HISTORY_CAPACITY / LLM_STALE_REPORT).'),
          503: errorResponse('Хранилище истории недоступно.'),
        },
      },
    },
    '/api/v1/browser/github-scans/{scanId}/llm/chat': {
      post: {
        tags: ['GitHub-сканы'],
        operationId: 'sendGitHubChatQuestion',
        summary: 'Задать вопрос по GitHub-отчёту',
        description:
          'Отправляет вопрос по GitHub-отчёту и возвращает подтверждённый ответ с цитатами. В публичной компоновке требуется сохранённое согласие: consent содержит accepted:true, policyVersion и grantRevision (32 hex). ' +
          'Accept: application/x-ndjson включает конечный NDJSON-поток кадров (usage, citation, delta, done/error); иначе возвращается JSON. Требует cookie, точный Origin и JSON до 8 КиБ.',
        security: cookieSecurity,
        parameters: [
          originParameter(),
          scanIdV4Path(),
          headerParameter(
            'Accept',
            'Формат ответа: application/json (по умолчанию) или application/x-ndjson.',
            { type: 'string', enum: ['application/json', 'application/x-ndjson'], default: 'application/json' },
            false,
          ),
        ],
        requestBody: { required: true, content: jsonContent(ref('ChatRequest')) },
        responses: {
          200: {
            description: 'Ответ чата в JSON или конечный NDJSON-поток.',
            headers: noStoreHeaders,
            content: {
              'application/json': { schema: ref('ChatCompletionResponse') },
              'application/x-ndjson': {
                schema: {
                  type: 'string',
                  description:
                    'NDJSON-кадры (по одному JSON-объекту на строку): общие поля v:1, deliveryMode, scanId, digest, platform, reportVersion, epoch, revision, mutationId, turnId; type: usage | citation | delta | done | error; seq — номер кадра.',
                },
              },
            },
          },
          400: errorResponse('Некорректное тело (LLM_INVALID_REQUEST).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin, доступ или согласие запрещены (LLM_CONSENT_REQUIRED / INVALID_ORIGIN).'),
          404: errorResponse('Скан не найден.'),
          406: errorResponse('Недопустимый Accept (LLM_INVALID_REQUEST).'),
          409: errorResponse('Конфликт истории, устаревший отчёт или политика (LLM_HISTORY_CONFLICT / LLM_STALE_REPORT / LLM_STALE_POLICY / LLM_REQUEST_ABORTED).'),
          503: errorResponse('Провайдер, квота или хранилище недоступны (LLM_* / LLM_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/context': {
      get: {
        tags: ['ИИ и переводы'],
        operationId: 'getImageSummaryContext',
        summary: 'Контекст ИИ-сводки образа',
        description:
          'Возвращает binding отчёта, доступность ИИ-сводки, policyVersion, disclosure и счётчики находок для публичного отчёта. Не обращается к провайдеру.',
        security: cookieSecurity,
        parameters: [scanIdPath()],
        responses: {
          200: response('Контекст ИИ-сводки.', ref('LlmSummaryContext')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          503: errorResponse('Сервис недоступен.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/readiness': {
      get: {
        tags: ['ИИ и переводы'],
        operationId: 'getImageLlmReadiness',
        summary: 'Готовность ИИ по скану образа',
        description:
          'Проверяет владельца и публичный отчёт, затем сообщает локальную готовность ИИ-провайдера, учетных данных, квот и истории без отправки данных наружу.',
        security: cookieSecurity,
        parameters: [scanIdPath()],
        responses: {
          200: response('Готовность ИИ-функций для отчёта.', ref('LlmReadiness')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден или отчёт не поддерживается.'),
          503: errorResponse('Сервис недоступен.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/usage': {
      get: {
        tags: ['ИИ и переводы'],
        operationId: 'getImageLlmUsage',
        summary: 'Использование ИИ-лимитов по скану',
        description: 'Возвращает снимок квот пользователя и скана для ИИ-операций образа либо признак недоступности/отключённости.',
        security: cookieSecurity,
        parameters: [scanIdPath()],
        responses: {
          200: response('Использование квот ИИ.', ref('LlmUsage')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          503: errorResponse('Сервис недоступен.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/summary': {
      get: {
        tags: ['ИИ и переводы'],
        operationId: 'getImageSummary',
        summary: 'Сохранённая ИИ-сводка образа',
        description:
          'Возвращает ранее сгенерированную и сохранённую ИИ-сводку по текущему снимку отчёта без обращения к провайдеру. ' +
          'Если сохранённой сводки нет — 404 LLM_SUMMARY_MISSING. Заголовок X-LLM-Summary-Retention = durable-owner-scan.',
        security: cookieSecurity,
        parameters: [scanIdPath()],
        responses: {
          200: {
            ...response('Сохранённая ИИ-сводка.', ref('SummaryResponse')),
            headers: {
              ...noStoreHeaders,
              'X-LLM-Summary-Retention': {
                description: 'Политика хранения сводки.',
                schema: { type: 'string', enum: ['durable-owner-scan'] },
              },
            },
          },
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден (SCAN_NOT_FOUND) или сводка отсутствует (LLM_SUMMARY_MISSING).'),
          503: errorResponse('Хранилище сводок недоступно (LLM_HISTORY_UNAVAILABLE / LLM_UNAVAILABLE).'),
        },
      },
      post: {
        tags: ['ИИ и переводы'],
        operationId: 'generateImageSummary',
        summary: 'Сгенерировать ИИ-сводку образа',
        description:
          'Генерирует и сохраняет проверяемую ИИ-сводку по публичному отчёту. Тело должно содержать ровно reportVersion, consent:{accepted:true,policyVersion} и intent:"automatic"|"explicit". ' +
          'intent:"automatic" разрешён только при сохранённых настройках аккаунта autoSummary:true с актуальной revision; intent:"explicit" — явный запуск пользователя. ' +
          'Требует cookie, точный Origin и JSON до 1 КиБ. Ответ содержит hypotheses и scannerFacts; для публичного профиля также findingCount, findingCounts, identifierCounts, coverage, contextSelection.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders([scanIdPath()]),
        requestBody: { required: true, content: jsonContent(ref('SummaryRequest')) },
        responses: {
          200: {
            ...response('Сводка сгенерирована или получена из сохранённой.', ref('SummaryResponse')),
            headers: {
              ...noStoreHeaders,
              'X-LLM-Summary-Retention': {
                description: 'Политика хранения сводки.',
                schema: { type: 'string', enum: ['durable-owner-scan'] },
              },
            },
          },
          400: errorResponse('Некорректное тело или intent (LLM_INVALID_REQUEST).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin или согласие/настройка не разрешают генерацию (LLM_CONSENT_REQUIRED / INVALID_ORIGIN).'),
          404: errorResponse('Скан не найден.'),
          409: errorResponse('Устаревший отчёт/политика, нет доказательств или лимит контекста (LLM_STALE_REPORT / LLM_STALE_POLICY / LLM_NO_EVIDENCE / LLM_CONTEXT_LIMIT / LLM_HISTORY_CONFLICT / LLM_HISTORY_CAPACITY).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          503: errorResponse('Провайдер, квота или хранилище недоступны (LLM_* / LLM_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/history': {
      get: {
        tags: ['ИИ и переводы'],
        operationId: 'getImageChatHistory',
        summary: 'История ИИ-чата по скану образа',
        description: 'Возвращает сохранённую историю чата (turns, decisions, pending) и текущие epoch/revision для отчёта образа.',
        security: cookieSecurity,
        parameters: [scanIdPath()],
        responses: {
          200: response('История чата.', ref('ChatHistoryResponse')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          409: errorResponse('Снимок отчёта изменился (LLM_STALE_REPORT).'),
          503: errorResponse('Хранилище истории недоступно (LLM_HISTORY_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/chat/context': {
      get: {
        tags: ['ИИ и переводы'],
        operationId: 'getImageChatContext',
        summary: 'Контекст ИИ-чата по скану образа',
        description:
          'Возвращает epoch/revision, enabled, policyVersion, disclosure, лимиты вопроса и признак ожидающего запроса. В публичной компоновке требует сохранённого согласия (requiresSavedConsent:true).',
        security: cookieSecurity,
        parameters: [scanIdPath()],
        responses: {
          200: response('Контекст чата.', ref('ChatContext')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          503: errorResponse('Сервис недоступен.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/chat/usage': {
      get: {
        tags: ['ИИ и переводы'],
        operationId: 'getImageChatUsage',
        summary: 'Использование лимитов ИИ-чата',
        description: 'Возвращает снимок квот пользователя и скана для ИИ-чата либо признак недоступности.',
        security: cookieSecurity,
        parameters: [scanIdPath()],
        responses: {
          200: response('Использование квот чата.', ref('ChatUsage')),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          503: errorResponse('Сервис недоступен.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/history/decision': {
      post: {
        tags: ['ИИ и переводы'],
        operationId: 'appendImageChatDecision',
        summary: 'Зафиксировать решение пользователя',
        description:
          'Добавляет решение пользователя в историю чата с проверкой epoch/revision/reportVersion и уникальности findingIds. Требует cookie, точный Origin и JSON до 8 КиБ.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders([scanIdPath()]),
        requestBody: { required: true, content: jsonContent(ref('ChatDecisionRequest')) },
        responses: {
          200: response('Обновлённая история чата.', ref('ChatHistoryResponse')),
          400: errorResponse('Некорректное тело (LLM_INVALID_REQUEST).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin или доступ запрещены.'),
          404: errorResponse('Скан не найден.'),
          409: errorResponse('Конфликт версии/снимка (LLM_HISTORY_CONFLICT / LLM_HISTORY_CAPACITY / LLM_STALE_REPORT).'),
          503: errorResponse('Хранилище истории недоступно.'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/chat': {
      post: {
        tags: ['ИИ и переводы'],
        operationId: 'sendImageChatQuestion',
        summary: 'Задать вопрос по отчёту образа',
        description:
          'Отправляет вопрос по отчёту образа и возвращает подтверждённый ответ с цитатами. В публичной компоновке требуется сохранённое согласие: consent содержит accepted:true, policyVersion и grantRevision (32 hex). ' +
          'Accept: application/x-ndjson включает конечный NDJSON-поток кадров (usage, citation, delta, done/error); иначе — JSON. Требует cookie, точный Origin и JSON до 8 КиБ.',
        security: cookieSecurity,
        parameters: [
          originParameter(),
          scanIdPath(),
          headerParameter(
            'Accept',
            'Формат ответа: application/json (по умолчанию) или application/x-ndjson.',
            { type: 'string', enum: ['application/json', 'application/x-ndjson'], default: 'application/json' },
            false,
          ),
        ],
        requestBody: { required: true, content: jsonContent(ref('ChatRequest')) },
        responses: {
          200: {
            description: 'Ответ чата в JSON или конечный NDJSON-поток.',
            headers: noStoreHeaders,
            content: {
              'application/json': { schema: ref('ChatCompletionResponse') },
              'application/x-ndjson': {
                schema: {
                  type: 'string',
                  description:
                    'NDJSON-кадры (по одному JSON-объекту на строку): v:1, deliveryMode, scanId, digest, platform, reportVersion, epoch, revision, mutationId, turnId, type (usage/citation/delta/done/error), seq, payload.',
                },
              },
            },
          },
          400: errorResponse('Некорректное тело (LLM_INVALID_REQUEST).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin, доступ или согласие запрещены (LLM_CONSENT_REQUIRED / INVALID_ORIGIN).'),
          404: errorResponse('Скан не найден.'),
          406: errorResponse('Недопустимый Accept (LLM_INVALID_REQUEST).'),
          409: errorResponse('Конфликт истории, устаревший отчёт или политика (LLM_HISTORY_CONFLICT / LLM_STALE_REPORT / LLM_STALE_POLICY / LLM_REQUEST_ABORTED).'),
          503: errorResponse('Провайдер, квота или хранилище недоступны (LLM_* / LLM_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/translation': {
      post: {
        tags: ['ИИ и переводы'],
        operationId: 'translateSelectedAdvisory',
        summary: 'Перевести выбранное описание уязвимости на русский',
        description:
          'Переводит только нормализованные title/description выбранной оценки advisory на русский через OpenRouter. ' +
          'Тело должно содержать reportVersion, findingId (vuln-<64 hex>), assessmentIndex (0–15), sourceVersion, targetLanguage:"ru", consent:{accepted:true,policyVersion} и необязательный intent:"automatic"|"manual". ' +
          'intent:"automatic" разрешён только при сохранённых настройках аккаунта language:"ru" с актуальной revision. Query-строка запрещена. Требует cookie, Origin и JSON до 1 КиБ; кэш перевода не сохраняется.',
        security: cookieSecurity,
        parameters: mutationJsonHeaders([scanIdPath()]),
        requestBody: { required: true, content: jsonContent(ref('TranslationRequest')) },
        responses: {
          200: response('Перевод выбранного advisory.', ref('TranslationResponse')),
          400: errorResponse('Некорректный запрос (LLM_INVALID_REQUEST).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Origin или согласие/настройки запрещены (LLM_CONSENT_REQUIRED / INVALID_ORIGIN).'),
          404: errorResponse('Скан или оценка advisory не найдены.'),
          409: errorResponse('Устаревший отчёт/источник/политика или перевод недоступен (LLM_STALE_REPORT / LLM_STALE_SOURCE / LLM_STALE_POLICY / LLM_TRANSLATION_UNAVAILABLE / LLM_CONTEXT_LIMIT).'),
          415: errorResponse('Ожидается application/json (INVALID_CONTENT_TYPE).'),
          503: errorResponse('Провайдер, квота или сервис недоступны (LLM_* / LLM_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/translation/context': {
      get: {
        tags: ['ИИ и переводы'],
        operationId: 'getTranslationContext',
        summary: 'Контекст перевода advisory',
        description:
          'Возвращает binding выбранного advisory, targetLanguage:"ru", источник, enabled, policyVersion и disclosure. ' +
          'Query-строка должна содержать ровно findingId (vuln-<64 hex>) и assessmentIndex (0–15).',
        security: cookieSecurity,
        parameters: [
          scanIdPath(),
          queryParameter('findingId', 'Идентификатор уязвимости формата vuln-<64 hex>.', { type: 'string', pattern: '^vuln-[a-f0-9]{64}$' }, true),
          queryParameter('assessmentIndex', 'Индекс оценки advisory (целое 0–15).', { type: 'string', pattern: '^(?:[0-9]|1[0-5])$' }, true),
        ],
        responses: {
          200: response('Контекст перевода.', ref('TranslationContext')),
          400: errorResponse('Некорректные или лишние query-параметры (LLM_INVALID_REQUEST).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан или оценка не найдены (SCAN_NOT_FOUND).'),
          409: errorResponse('Устаревший отчёт/политика (LLM_STALE_REPORT / LLM_STALE_POLICY).'),
          503: errorResponse('Сервис недоступен (LLM_UNAVAILABLE).'),
        },
      },
    },
    '/api/v1/browser/scans/{scanId}/llm/translation/readiness': {
      get: {
        tags: ['ИИ и переводы'],
        operationId: 'getTranslationReadiness',
        summary: 'Готовность перевода advisory',
        description:
          'Проверяет владельца/отчёт и возвращает локальную готовность перевода OpenRouter (credential, quota, blockers) без ключей и без обращения к провайдеру. Query-строка запрещена.',
        security: cookieSecurity,
        parameters: [scanIdPath()],
        responses: {
          200: response('Готовность перевода.', ref('TranslationReadiness')),
          400: errorResponse('Передана query-строка (nginx 400).'),
          401: errorResponse('Нет действительной сессии (UNAUTHORIZED).'),
          403: errorResponse('Доступ запрещён.'),
          404: errorResponse('Скан не найден.'),
          409: errorResponse('Устаревший отчёт/политика (LLM_STALE_REPORT / LLM_STALE_POLICY).'),
          503: errorResponse('Сервис недоступен (LLM_UNAVAILABLE).'),
        },
      },
    },
  };

  return paths;
}

function buildSchemas(baseContract) {
  const baseSchemas = structuredClone(baseContract.components.schemas);
  const baseSecurity = structuredClone(baseContract.components.securitySchemes);
  baseSecurity.demoSession.description = 'HttpOnly cookie demo_session, устанавливаемая /api/v1/auth/login и /api/v1/auth/register.';

  const schemas = {
    // Схемы из contracts/browser/openapi.json используются как основа двух операций.
    ...baseSchemas,
    ErrorResponse: {
      type: 'object',
      additionalProperties: true,
      required: ['errorCode'],
      properties: {
        errorCode: { type: 'string', description: 'Машиночитаемый код ошибки.' },
        retryAfterSeconds: { type: 'integer', minimum: 1, description: 'Рекомендуемая задержка повтора, секунды.' },
        limitReason: { type: 'string', description: 'Причина ограничения (rate / concurrency / capacity).' },
        failureDetail: { type: 'object', additionalProperties: true },
      },
    },
    User: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'email'],
      properties: {
        id: { type: 'string', description: 'Внутренний идентификатор субъекта; используется в X-Archive-Subject и полях subject.' },
        email: { type: 'string', format: 'email' },
      },
    },
    Credentials: {
      type: 'object',
      additionalProperties: false,
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', format: 'email', maxLength: 254 },
        password: { type: 'string', minLength: 12, maxLength: 128, description: 'Пароль: 12–128 байт UTF-8.' },
      },
    },
    ReportPreferences: {
      type: 'object',
      additionalProperties: false,
      required: ['subject', 'language', 'autoSummary', 'revision'],
      properties: {
        subject: { type: 'string' },
        language: { type: 'string', enum: ['original', 'ru'] },
        autoSummary: { type: 'boolean' },
        revision: {
          type: 'string',
          nullable: true,
          enum: ['report-automation-v4-remediation', null],
        },
      },
    },
    ReportPreferencesInput: {
      type: 'object',
      additionalProperties: false,
      required: ['subject', 'language', 'autoSummary', 'revision'],
      properties: {
        subject: { type: 'string', description: 'Должен совпадать с id текущего пользователя.' },
        language: { type: 'string', enum: ['original', 'ru'] },
        autoSummary: { type: 'boolean' },
        revision: { type: 'string', enum: ['report-automation-v4-remediation'] },
      },
    },
    ChatConsent: {
      type: 'object',
      additionalProperties: false,
      required: ['subject', 'policyVersion', 'revision'],
      properties: {
        subject: { type: 'string' },
        policyVersion: { type: 'string', nullable: true, pattern: '^[a-f0-9]{64}$' },
        revision: { type: 'string', nullable: true, pattern: '^[a-f0-9]{32}$' },
      },
    },
    ChatConsentInput: {
      type: 'object',
      additionalProperties: false,
      required: ['subject', 'policyVersion', 'revision'],
      properties: {
        subject: { type: 'string', description: 'Должен совпадать с id текущего пользователя.' },
        policyVersion: { type: 'string', nullable: true, pattern: '^[a-f0-9]{64}$' },
        revision: { type: 'string', nullable: true, pattern: '^[a-f0-9]{32}$', description: 'Текущий revision для оптимистической блокировки или null.' },
      },
    },
    ChangePasswordRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['currentPassword', 'newPassword'],
      properties: {
        currentPassword: { type: 'string', minLength: 12, maxLength: 128 },
        newPassword: { type: 'string', minLength: 12, maxLength: 128 },
      },
    },
    RevokeAllRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['currentPassword'],
      properties: { currentPassword: { type: 'string', minLength: 12, maxLength: 128 } },
    },
    PasswordResetRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['email'],
      properties: { email: { type: 'string', format: 'email', maxLength: 254 } },
    },
    PasswordResetConfirmRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['token', 'newPassword'],
      properties: {
        token: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
        newPassword: { type: 'string', minLength: 12, maxLength: 128 },
      },
    },
    PasswordResetAccepted: {
      type: 'object',
      additionalProperties: false,
      required: ['status'],
      properties: { status: { type: 'string', enum: ['accepted'] } },
    },
    LifetimeBudget: {
      type: 'object',
      additionalProperties: false,
      required: ['limitMicros', 'usedMicros', 'heldMicros', 'remainingMicros'],
      properties: {
        limitMicros: { type: 'integer', minimum: 0 },
        usedMicros: { type: 'integer', minimum: 0 },
        heldMicros: { type: 'integer', minimum: 0 },
        remainingMicros: { type: 'integer', minimum: 0 },
      },
    },
    AccountLlmUsage: {
      oneOf: [
        {
          type: 'object',
          additionalProperties: false,
          required: ['subject', 'available', 'lifetimeBudget'],
          properties: {
            subject: { type: 'string' },
            available: { type: 'boolean', enum: [true] },
            lifetimeBudget: ref('LifetimeBudget'),
          },
        },
        {
          type: 'object',
          additionalProperties: false,
          required: ['subject', 'available', 'reason'],
          properties: {
            subject: { type: 'string' },
            available: { type: 'boolean', enum: [false] },
            reason: { type: 'string', enum: ['unavailable'] },
          },
        },
      ],
    },
    ScanCheck: { type: 'string', enum: ['secret', 'sbom', 'vuln', 'config'] },
    ScanCheckList: {
      type: 'array',
      minItems: 1,
      maxItems: 4,
      uniqueItems: true,
      items: ref('ScanCheck'),
      description: 'Уникальные проверки в строгом порядке: secret, sbom, vuln, config.',
    },
    ImageScanRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['imageReference', 'checks', 'scope', 'idempotencyKey'],
      properties: {
        imageReference: {
          type: 'string',
          maxLength: 512,
          pattern: '^registry-1\\.docker\\.io/[a-z0-9]+(?:[._-][a-z0-9]+)*/[a-z0-9]+(?:[._-][a-z0-9]+)*(?:/[a-z0-9]+(?:[._-][a-z0-9]+)*)*(?::[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}|@sha256:[a-f0-9]{64})$',
          description: 'Явная каноническая ссылка Docker Hub без схемы и неявных нормализаций (обязательно <registry>/<owner>/<repo>). Допускается тег или digest.',
        },
        checks: ref('ScanCheckList'),
        scope: { type: 'string', enum: ['image'] },
        idempotencyKey: { type: 'string', pattern: '^[A-Za-z0-9_-]{8,128}$' },
      },
    },
    ImageEligibilityRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['imageReference', 'checks'],
      properties: {
        imageReference: { type: 'string', maxLength: 512 },
        checks: ref('ScanCheckList'),
      },
    },
    ImageEligibilityResult: {
      type: 'object',
      additionalProperties: false,
      required: ['imageReference', 'eligible', 'eligibility', 'allowedCheckSets', 'reason'],
      properties: {
        imageReference: { type: 'string' },
        eligible: { type: 'boolean' },
        failureDetail: { type: 'object', additionalProperties: true },
        eligibility: {
          type: 'string',
          enum: ['alpine-only', 'isolated-exact-profile', 'qualified-exact-profile', 'public-hub-profile', 'unsupported'],
        },
        allowedCheckSets: { type: 'array', items: ref('ScanCheckList') },
        qualificationId: { type: 'string' },
        reason: { type: 'string', description: 'READY, UNSUPPORTED_SCAN, DB_UNAVAILABLE или SCANNER_UNAVAILABLE.' },
      },
    },
    ImageSearchSuggestion: {
      type: 'object',
      additionalProperties: false,
      required: ['label', 'reference', 'scannable', 'kind', 'tagConfirmed', 'eligibility', 'reason', 'checks'],
      properties: {
        label: { type: 'string' },
        reference: { type: 'string' },
        scannable: { type: 'boolean' },
        kind: { type: 'string', enum: ['tag', 'repository'] },
        tagConfirmed: { type: 'boolean' },
        eligibility: {
          type: 'string',
          enum: ['alpine-only', 'isolated-exact-profile', 'qualified-exact-profile', 'public-hub-profile', 'unsupported'],
        },
        allowedCheckSets: { type: 'array', items: ref('ScanCheckList') },
        qualificationId: { type: 'string' },
        reason: { type: 'string' },
        checks: {
          type: 'object',
          additionalProperties: false,
          required: ['secret', 'sbom', 'vuln'],
          properties: {
            secret: { type: 'boolean' },
            sbom: { type: 'boolean' },
            vuln: { type: 'string', enum: ['conditional', 'unsupported'] },
          },
        },
      },
    },
    ImageSearchPolicy: {
      type: 'object',
      additionalProperties: false,
      required: [
        'pageSize', 'maxPages', 'maxCandidates', 'maxPageBytes', 'maxBytes', 'idleMs', 'maxFetchMs',
        'maxTotalMs', 'maxActivePerProcess', 'maxActivePerSubject', 'maxRequestsPerSubject', 'rateWindowMs',
        'maxSessions', 'maxRateEntries', 'scope',
      ],
      properties: {
        pageSize: { type: 'integer' },
        maxPages: { type: 'integer' },
        maxCandidates: { type: 'integer' },
        maxPageBytes: { type: 'integer' },
        maxBytes: { type: 'integer' },
        idleMs: { type: 'integer' },
        maxFetchMs: { type: 'integer' },
        maxTotalMs: { type: 'integer' },
        maxActivePerProcess: { type: 'integer' },
        maxActivePerSubject: { type: 'integer' },
        maxRequestsPerSubject: { type: 'integer' },
        rateWindowMs: { type: 'integer' },
        maxSessions: { type: 'integer' },
        maxRateEntries: { type: 'integer' },
        scope: { type: 'string', enum: ['process-local'] },
      },
    },
    ImageSearchPage: {
      type: 'object',
      additionalProperties: false,
      required: ['items', 'nextCursor', 'state', 'loaded', 'pages', 'policy'],
      properties: {
        items: { type: 'array', maxItems: 60, items: ref('ImageSearchSuggestion') },
        nextCursor: { type: 'string', nullable: true, pattern: '^[a-f0-9]{48}$' },
        state: { type: 'string', enum: ['more-available', 'terminal', 'quota-exhausted'] },
        loaded: { type: 'integer', minimum: 0 },
        pages: { type: 'integer', minimum: 1 },
        policy: ref('ImageSearchPolicy'),
      },
    },
    ScanReceipt: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId'],
      properties: { scanId: { type: 'string', format: 'uuid' } },
    },
    ScanCancelReceipt: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'state'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        state: { type: 'string', enum: ['cancelled'] },
      },
    },
    CancelledState: {
      type: 'object',
      additionalProperties: false,
      required: ['state'],
      properties: { state: { type: 'string', enum: ['cancelled'] } },
    },
    ScanProgress: {
      type: 'object',
      additionalProperties: false,
      required: ['basis', 'requestedChecks', 'outcomes', 'resolvedChecks', 'checkedChecks'],
      properties: {
        basis: { type: 'string', enum: ['durable-outcomes-v1'] },
        requestedChecks: { type: 'array', items: ref('ScanCheck') },
        outcomes: { type: 'object', additionalProperties: true },
        resolvedChecks: { type: 'integer', minimum: 0 },
        checkedChecks: { type: 'integer', minimum: 0 },
      },
    },
    ScanStatus: {
      type: 'object',
      additionalProperties: true,
      required: ['scanId', 'state'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        state: { type: 'string', enum: ['queued', 'running', 'completed', 'partial', 'failed', 'cancelled'] },
        createdAt: { type: 'string', format: 'date-time' },
        imageReference: { type: 'string' },
        profile: { type: 'string', enum: ['public-hub-amd64-v1'] },
        checks: { type: 'array', items: ref('ScanCheck') },
        perCheck: { type: 'object', additionalProperties: true },
        progress: ref('ScanProgress'),
        config: { type: 'object', nullable: true, additionalProperties: true },
        result: { type: 'object', nullable: true, additionalProperties: true },
        imageProfile: { type: 'object', additionalProperties: true },
        coverage: { type: 'string', enum: ['image'] },
        checkedIsNotSafe: { type: 'boolean' },
        analystReviewAvailable: { type: 'boolean' },
        identifierCounts: { type: 'object', additionalProperties: true },
      },
    },
    ReportPage: {
      type: 'object',
      additionalProperties: false,
      required: ['version', 'limit', 'offset', 'returnedCount', 'totalCount', 'matchedCount', 'sort', 'filters'],
      properties: {
        version: { type: 'integer', enum: [1] },
        limit: { type: 'integer', enum: [5, 7, 10, 25, 50] },
        offset: { type: 'integer', minimum: 0 },
        returnedCount: { type: 'integer', minimum: 0 },
        totalCount: { type: 'integer', nullable: true, minimum: 0 },
        matchedCount: { type: 'integer', nullable: true, minimum: 0 },
        sort: { type: 'string' },
        filters: { type: 'object', additionalProperties: true },
      },
    },
    VulnFinding: {
      type: 'object',
      additionalProperties: true,
      required: ['findingId', 'cveId', 'ecosystem', 'packageName', 'installedVersion', 'severity'],
      properties: {
        findingId: { type: 'string', pattern: '^vuln-[a-f0-9]{64}$' },
        cveId: { type: 'string' },
        ecosystem: { type: 'string' },
        packageName: { type: 'string' },
        installedVersion: { type: 'string' },
        severity: { type: 'string', enum: ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
        severitySources: { type: 'array', items: { type: 'string' } },
        provenanceRef: { type: 'string' },
        fixedVersion: { type: 'string', nullable: true },
        advisory: { type: 'object', nullable: true, additionalProperties: true },
      },
    },
    VulnReport: {
      type: 'object',
      additionalProperties: true,
      required: ['outcome'],
      properties: {
        outcome: { type: 'string', enum: ['checked', 'partial', 'unsupported', 'failed'] },
        coverage: { type: 'string', enum: ['image'] },
        image: { type: 'string' },
        platform: { type: 'string' },
        findings: { type: 'array', items: ref('VulnFinding') },
        findingCount: { type: 'integer', minimum: 0 },
        nextCursor: {
          nullable: true,
          oneOf: [{ type: 'integer' }, { type: 'string' }],
          description: 'Курсор следующей страницы (в report-v1 — base64url-строка, в legacy — целое смещение) или null в конце.',
        },
        db: { type: 'object', additionalProperties: true },
        os: { type: 'object', additionalProperties: true },
        node: { type: 'object', additionalProperties: true },
        scannerVersion: { type: 'string' },
        checkedAt: { type: 'string', format: 'date-time' },
        profile: { type: 'string', enum: ['public-hub-amd64-v1'] },
        identifierCounts: { type: 'object', additionalProperties: true },
        reason: { type: 'string' },
        errorCode: { type: 'string' },
        failureDetail: { type: 'object', additionalProperties: true },
      },
    },
    SbomComponent: {
      type: 'object',
      additionalProperties: false,
      required: ['ecosystem', 'name', 'version'],
      properties: {
        ecosystem: {
          type: 'string',
          enum: ['apk', 'deb', 'rpm', 'npm', 'pypi', 'gem', 'gomod', 'cargo', 'maven', 'composer', 'nuget'],
        },
        name: { type: 'string' },
        version: { type: 'string' },
      },
    },
    SbomReport: {
      type: 'object',
      additionalProperties: true,
      required: ['outcome'],
      properties: {
        outcome: { type: 'string', enum: ['checked', 'partial', 'unsupported', 'failed'] },
        coverage: { type: 'string', enum: ['image'] },
        image: { type: 'string' },
        platform: { type: 'string' },
        os: { type: 'object', additionalProperties: true },
        components: { type: 'array', items: ref('SbomComponent') },
        componentCount: { type: 'integer', minimum: 0 },
        nextCursor: {
          nullable: true,
          oneOf: [{ type: 'integer' }, { type: 'string' }],
          description: 'Курсор следующей страницы (в report-v1 — base64url-строка, в legacy — целое смещение) или null в конце.',
        },
        scannerVersion: { type: 'string' },
        checkedAt: { type: 'string', format: 'date-time' },
        reason: { type: 'string' },
        errorCode: { type: 'string' },
        failureDetail: { type: 'object', additionalProperties: true },
      },
    },
    SbomDependenciesResponse: {
      oneOf: [
        {
          type: 'object',
          additionalProperties: false,
          required: ['outcome', 'scanId', 'image', 'platform', 'os', 'components', 'dependencyGraph'],
          properties: {
            outcome: { type: 'string', enum: ['available'] },
            scanId: { type: 'string', format: 'uuid' },
            image: { type: 'string' },
            platform: { type: 'string' },
            os: { type: 'object', additionalProperties: true },
            components: { type: 'array', items: ref('SbomComponent') },
            dependencyGraph: {
              type: 'object',
              additionalProperties: false,
              required: ['version', 'edges'],
              properties: {
                version: { type: 'integer', enum: [1] },
                edges: {
                  type: 'array',
                  maxItems: 4096,
                  items: {
                    type: 'array',
                    minItems: 2,
                    maxItems: 2,
                    items: { type: 'integer' },
                  },
                  description: 'Пары индексов [from, to]; индексы указывают на компоненты или -1 (образ), -2 (ОС).',
                },
              },
            },
          },
        },
        {
          type: 'object',
          additionalProperties: false,
          required: ['outcome', 'scanId', 'reason'],
          properties: {
            outcome: { type: 'string', enum: ['unavailable'] },
            scanId: { type: 'string', format: 'uuid' },
            reason: { type: 'string', enum: ['SBOM_NOT_CHECKED', 'NO_GRAPH'] },
          },
        },
      ],
    },
    SecretFinding: {
      type: 'object',
      additionalProperties: true,
      required: ['findingId', 'ruleId', 'line', 'evidenceRef'],
      properties: {
        findingId: { type: 'string' },
        ruleId: { type: 'string' },
        line: { type: 'integer', nullable: true },
        evidenceRef: { type: 'string' },
      },
    },
    SecretReport: {
      type: 'object',
      additionalProperties: true,
      required: ['findings'],
      properties: {
        findings: { type: 'array', items: ref('SecretFinding') },
        nextCursor: {
          nullable: true,
          oneOf: [{ type: 'integer' }, { type: 'string' }],
          description: 'Курсор следующей страницы (в report-v1 — base64url-строка, в legacy — целое смещение) или null в конце.',
        },
        coverage: {
          type: 'object',
          nullable: true,
          additionalProperties: true,
          properties: {
            check: { type: 'string', enum: ['secret'] },
            outcome: { type: 'string' },
            coverage: { type: 'string', enum: ['image'] },
            findingCount: { type: 'integer', nullable: true },
            errorCode: { type: 'string', nullable: true },
            scannerVersion: { type: 'string' },
            checkedAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    ReviewTarget: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'findingId', 'digest', 'platform', 'checkedAt', 'snapshotKey'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        findingId: { type: 'string', pattern: '^vuln-[a-f0-9]{64}$' },
        digest: { type: 'string' },
        platform: { type: 'string' },
        checkedAt: { type: 'string', format: 'date-time' },
        snapshotKey: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      },
    },
    ReviewEvent: {
      type: 'object',
      additionalProperties: false,
      required: ['revision', 'decision', 'reason', 'reviewOn', 'recordedAt'],
      properties: {
        revision: { type: 'integer', minimum: 1, maximum: 20 },
        decision: { type: 'string', enum: ['track', 'exception'] },
        reason: { type: 'string', minLength: 5, maxLength: 500 },
        reviewOn: { type: 'string', format: 'date' },
        recordedAt: { type: 'integer', minimum: 0, description: 'Unix-время в миллисекундах.' },
      },
    },
    FindingReview: {
      type: 'object',
      additionalProperties: false,
      required: ['target', 'evaluatedAt', 'revision', 'state', 'history'],
      properties: {
        target: ref('ReviewTarget'),
        evaluatedAt: { type: 'integer', minimum: 0 },
        revision: { type: 'integer', minimum: 0, maximum: 20 },
        state: { type: 'string', enum: ['unreviewed', 'current', 'due'] },
        history: { type: 'array', items: ref('ReviewEvent') },
      },
    },
    ArchiveRow: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'createdAt', 'imageReference', 'state'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        createdAt: { type: 'string', format: 'date-time' },
        imageReference: { type: 'string', minLength: 1, maxLength: 512 },
        state: { type: 'string', enum: ['running', 'completed', 'partial', 'failed', 'cancelled'] },
      },
    },
    ArchiveList: {
      type: 'object',
      additionalProperties: false,
      required: ['scans'],
      properties: { scans: { type: 'array', maxItems: 50, items: ref('ArchiveRow') } },
    },
    ArchiveFinding: {
      type: 'object',
      additionalProperties: false,
      required: ['severity', 'title'],
      properties: {
        severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low', 'info'] },
        title: { type: 'string' },
        detail: { type: 'string' },
      },
    },
    ArchiveCheck: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'state', 'summary', 'findings'],
      properties: {
        id: {
          type: 'string',
          enum: ['user', 'packages', 'permissions', 'base', 'secrets', 'healthcheck', 'layers', 'policy', 'trivy', 'grype', 'syft', 'hadolint', 'dockle', 'clamav', 'cosign', 'conftest'],
        },
        state: { type: 'string', enum: ['passed', 'findings', 'partial', 'unavailable', 'failed'] },
        summary: { type: 'string' },
        findings: { type: 'array', maxItems: 200, items: ref('ArchiveFinding') },
        total: { type: 'integer', minimum: 0 },
      },
    },
    ArchiveReport: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'createdAt', 'imageReference', 'imageId', 'platform', 'archiveBytes', 'layers', 'checks', 'packages'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        createdAt: { type: 'string', format: 'date-time' },
        imageReference: { type: 'string' },
        imageId: { type: 'string', pattern: '^sha256:[a-f0-9]{64}$' },
        platform: { type: 'string' },
        archiveBytes: { type: 'integer', minimum: 1 },
        layers: {
          type: 'array',
          maxItems: 256,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['size', 'files', 'wastedBytes'],
            properties: {
              size: { type: 'integer', minimum: 0 },
              files: { type: 'integer', minimum: 0 },
              wastedBytes: { type: 'integer', minimum: 0 },
            },
          },
        },
        checks: { type: 'array', items: ref('ArchiveCheck') },
        packages: {
          type: 'array',
          maxItems: 5000,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'version', 'type'],
            properties: {
              name: { type: 'string' },
              version: { type: 'string' },
              type: { type: 'string' },
            },
          },
        },
      },
    },
    ArchiveJob: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'createdAt', 'imageReference', 'state', 'report', 'errorCode'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        createdAt: { type: 'string', format: 'date-time' },
        imageReference: { type: 'string' },
        state: { type: 'string', enum: ['running', 'completed', 'partial', 'failed', 'cancelled'] },
        report: {
          type: 'object',
          nullable: true,
          additionalProperties: true,
          description: 'Полный отчёт ArchiveReport для completed/partial; null в остальных состояниях.',
        },
        errorCode: {
          type: 'string',
          nullable: true,
          enum: ['INVALID_ARCHIVE', 'ARCHIVE_UNAVAILABLE', 'ARCHIVE_TIMEOUT', null],
        },
      },
    },
    ScanHistoryRow: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'source', 'target', 'state', 'createdAt'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        source: { type: 'string', enum: ['image', 'github'] },
        target: { type: 'string' },
        state: { type: 'string', enum: ['queued', 'running', 'completed', 'partial', 'failed', 'cancelled'] },
        createdAt: { type: 'string', format: 'date-time' },
        imageTag: { type: 'string' },
      },
    },
    ScanHistoryPage: {
      type: 'object',
      additionalProperties: false,
      required: ['scans', 'nextCursor'],
      properties: {
        scans: { type: 'array', maxItems: 25, items: ref('ScanHistoryRow') },
        nextCursor: { type: 'string', nullable: true, pattern: '^[A-Za-z0-9_-]{1,106}$' },
      },
    },
    GitHubScanCreateRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['commitUrl', 'authorized', 'idempotencyKey'],
      properties: {
        commitUrl: {
          type: 'string',
          pattern: '^https://github\\.com/[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}/[A-Za-z0-9._-]{1,100}/commit/[0-9A-Fa-f]{40}$',
          description: 'Точный URL коммита GitHub (owner, repo, 40 hex SHA).',
        },
        authorized: { type: 'boolean', enum: [true] },
        idempotencyKey: { type: 'string', format: 'uuid', pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' },
      },
    },
    GitHubScanSummary: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'commitUrl', 'state', 'createdAt'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        commitUrl: { type: 'string' },
        state: { type: 'string', enum: ['queued', 'running', 'completed', 'partial', 'failed', 'cancelled'] },
        createdAt: { type: 'string', format: 'date-time' },
      },
    },
    GitHubScanListPage: {
      type: 'object',
      additionalProperties: false,
      required: ['scans', 'nextCursor'],
      properties: {
        scans: { type: 'array', maxItems: 25, items: ref('GitHubScanSummary') },
        nextCursor: { type: 'string', nullable: true, pattern: '^[1-9][0-9]{0,14}:[1-9][0-9]{0,14}$' },
      },
    },
    GitHubPackage: {
      type: 'object',
      additionalProperties: false,
      required: ['manifest', 'name', 'version'],
      properties: {
        manifest: { type: 'string' },
        name: { type: 'string' },
        version: { type: 'string' },
      },
    },
    GitHubAdvisory: {
      type: 'object',
      additionalProperties: false,
      required: ['manifest', 'id', 'packageName', 'installedVersion', 'fixedVersion', 'severity'],
      properties: {
        manifest: { type: 'string' },
        id: { type: 'string' },
        packageName: { type: 'string' },
        installedVersion: { type: 'string' },
        fixedVersion: { type: 'string', nullable: true },
        fixedVersions: { type: 'array', maxItems: 12, items: { type: 'string' } },
        severity: { type: 'string', enum: ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
        summary: { type: 'string', maxLength: 400 },
      },
    },
    GitHubStaticFinding: {
      type: 'object',
      additionalProperties: false,
      required: ['ruleId', 'path', 'line'],
      properties: {
        ruleId: { type: 'string' },
        path: { type: 'string', nullable: true },
        line: { type: 'integer', nullable: true },
      },
    },
    GitHubStaticResult: {
      type: 'object',
      additionalProperties: false,
      required: ['outcome', 'inspectedFiles', 'findings'],
      properties: {
        outcome: { type: 'string', enum: ['checked', 'partial', 'unsupported', 'failed'] },
        inspectedFiles: { type: 'integer', minimum: 0 },
        findings: { type: 'array', maxItems: 256, items: ref('GitHubStaticFinding') },
        findingsComplete: { type: 'boolean' },
        coverage: { type: 'object', additionalProperties: true },
      },
    },
    GitHubSourceReport: {
      type: 'object',
      additionalProperties: false,
      required: [
        'version', 'commitUrl', 'archiveSha256', 'checkedAt', 'trackedFiles', 'inspectedFiles', 'omittedFiles',
        'dependencies', 'vulnerabilities', 'secrets', 'configuration',
      ],
      properties: {
        version: { type: 'integer', enum: [1] },
        commitUrl: { type: 'string' },
        archiveSha256: { type: 'string' },
        checkedAt: { type: 'string', format: 'date-time' },
        trackedFiles: { type: 'integer', minimum: 0 },
        inspectedFiles: { type: 'integer', minimum: 0 },
        omittedFiles: { type: 'integer', minimum: 0 },
        omissions: { type: 'object', additionalProperties: { type: 'integer', minimum: 0 } },
        dependencies: {
          type: 'object',
          additionalProperties: false,
          required: ['outcome', 'lockfiles', 'packages'],
          properties: {
            outcome: { type: 'string', enum: ['checked', 'partial', 'unsupported', 'failed'] },
            lockfiles: { type: 'array', maxItems: 32, items: { type: 'string' } },
            packages: { type: 'array', maxItems: 4096, items: ref('GitHubPackage') },
          },
        },
        vulnerabilities: {
          type: 'object',
          additionalProperties: false,
          required: ['outcome', 'dbUpdatedAt', 'findings'],
          properties: {
            outcome: { type: 'string', enum: ['checked', 'partial', 'unsupported', 'failed'] },
            dbUpdatedAt: { type: 'string', nullable: true },
            findings: { type: 'array', maxItems: 500, items: ref('GitHubAdvisory') },
          },
        },
        secrets: ref('GitHubStaticResult'),
        configuration: ref('GitHubStaticResult'),
      },
    },
    GitHubScan: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'commitUrl', 'state', 'createdAt'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        commitUrl: { type: 'string' },
        state: { type: 'string', enum: ['queued', 'running', 'completed', 'partial', 'failed', 'cancelled'] },
        createdAt: { type: 'string', format: 'date-time' },
        stage: { type: 'string', enum: ['download', 'inspection', 'analysis', 'saving'] },
        stageUpdatedAt: { type: 'string', format: 'date-time' },
        report: { allOf: [ref('GitHubSourceReport')] },
        failureCode: {
          type: 'string',
          enum: ['GITHUB_NOT_FOUND', 'GITHUB_UNAVAILABLE', 'GITHUB_RATE_LIMITED', 'GITHUB_ARCHIVE_UNSUPPORTED', 'SOURCE_SCAN_FAILED'],
        },
      },
    },
    GitHubLunaContext: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'findingId', 'reportVersion', 'policyVersion', 'estimateMicros', 'remainingMicros', 'admission', 'explanation'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        findingId: { type: 'string' },
        reportVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        policyVersion: { type: 'string', nullable: true },
        estimateMicros: { type: 'integer', nullable: true, minimum: 0 },
        remainingMicros: { type: 'integer', nullable: true, minimum: 0 },
        admission: { type: 'string', enum: ['unavailable', 'fits', 'insufficient', 'policy_fault', 'already-sent'] },
        explanation: { type: 'array', nullable: true, items: { type: 'string' } },
        citations: { type: 'array', nullable: true, items: { type: 'array', items: { type: 'string' } } },
        findingCount: { type: 'integer', nullable: true },
        selection: {
          type: 'object',
          nullable: true,
          additionalProperties: false,
          properties: {
            totalFindings: { type: 'integer' },
            selectedFindings: { type: 'integer' },
            omittedFindings: { type: 'integer' },
          },
        },
      },
    },
    GitHubLunaSummaryRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['reportVersion', 'consent', 'intent'],
      properties: {
        reportVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        consent: { $ref: '#/components/schemas/ConsentAccepted' },
        intent: { type: 'string', enum: ['explicit'] },
      },
    },
    GitHubLunaExplanation: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'findingId', 'reportVersion', 'explanation'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        findingId: { type: 'string' },
        reportVersion: { type: 'string' },
        explanation: { type: 'array', items: { type: 'string' } },
        citations: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
        findingCount: { type: 'integer', nullable: true },
        selection: {
          type: 'object',
          nullable: true,
          additionalProperties: false,
          properties: {
            totalFindings: { type: 'integer' },
            selectedFindings: { type: 'integer' },
            omittedFindings: { type: 'integer' },
          },
        },
      },
    },
    ConsentAccepted: {
      type: 'object',
      additionalProperties: false,
      required: ['accepted', 'policyVersion'],
      properties: {
        accepted: { type: 'boolean', enum: [true] },
        policyVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      },
    },
    ChatConsentGrant: {
      type: 'object',
      additionalProperties: false,
      required: ['accepted', 'policyVersion', 'grantRevision'],
      properties: {
        accepted: { type: 'boolean', enum: [true] },
        policyVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        grantRevision: {
          type: 'string',
          pattern: '^[a-f0-9]{32}$',
          description: 'Revision сохранённого согласия из GET/PUT /api/v1/auth/chat-consent.',
        },
      },
    },
    SummaryRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['reportVersion', 'consent', 'intent'],
      properties: {
        reportVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        consent: ref('ConsentAccepted'),
        intent: { type: 'string', enum: ['automatic', 'explicit'] },
      },
    },
    ChatDecisionRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['epoch', 'revision', 'mutationId', 'reportVersion', 'text', 'findingIds'],
      properties: {
        epoch: { type: 'string', format: 'uuid' },
        revision: { type: 'integer', minimum: 0 },
        mutationId: { type: 'string', format: 'uuid' },
        reportVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        text: { type: 'string', minLength: 1, maxLength: 2048, description: 'Текст решения; проверяется на запрещённые секреты/ссылки/разметку.' },
        findingIds: {
          type: 'array',
          maxItems: 32,
          uniqueItems: true,
          items: { type: 'string' },
          description: 'Уникальные findingId из текущего отчёта.',
        },
      },
    },
    ChatRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['epoch', 'revision', 'mutationId', 'reportVersion', 'question', 'consent'],
      properties: {
        epoch: { type: 'string', format: 'uuid' },
        revision: { type: 'integer', minimum: 0 },
        mutationId: { type: 'string', format: 'uuid' },
        reportVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        question: { type: 'string', minLength: 1, maxLength: 2048, description: 'Вопрос до 2048 байт UTF-8 без управляющих символов и запрещённых секретов/разметки.' },
        consent: ref('ChatConsentGrant'),
      },
    },
    ChatBinding: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'digest', 'platform', 'reportVersion'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        digest: { type: 'string', pattern: '^sha256:[a-f0-9]{64}$' },
        platform: { type: 'string', enum: ['linux/amd64', 'source'] },
        reportVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      },
    },
    ChatFinding: {
      type: 'object',
      additionalProperties: true,
      required: ['findingId', 'check', 'severity'],
      properties: {
        findingId: { type: 'string' },
        check: { type: 'string', enum: ['secret', 'sbom', 'vuln', 'config'] },
        severity: { type: 'string' },
      },
    },
    ChatSource: {
      allOf: [
        ref('ChatBinding'),
        {
          type: 'object',
          additionalProperties: false,
          required: ['finding'],
          properties: { finding: ref('ChatFinding') },
        },
      ],
    },
    ChatReply: {
      allOf: [
        ref('ChatBinding'),
        {
          type: 'object',
          additionalProperties: false,
          required: ['kind', 'text', 'sources'],
          properties: {
            kind: { type: 'string', enum: ['hypothesis'] },
            text: { type: 'string' },
            sources: { type: 'array', minItems: 1, maxItems: 32, items: ref('ChatSource') },
          },
        },
      ],
    },
    ChatReceipt: {
      type: 'object',
      additionalProperties: false,
      required: ['input', 'output', 'costMicros', 'source'],
      properties: {
        input: { type: 'integer', minimum: 0 },
        output: { type: 'integer', minimum: 0 },
        costMicros: { type: 'integer', minimum: 0 },
        source: { type: 'string' },
      },
    },
    ChatTurn: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'mutationId', 'state', 'question', 'report', 'createdAt'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        mutationId: { type: 'string', format: 'uuid' },
        state: { type: 'string', enum: ['pending', 'completed', 'failed', 'cancelled', 'interrupted'] },
        question: { type: 'string' },
        report: ref('ChatBinding'),
        createdAt: { type: 'integer', minimum: 0, description: 'Unix-время в миллисекундах.' },
        reply: ref('ChatReply'),
        usage: ref('ChatReceipt'),
      },
    },
    ChatDecision: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'mutationId', 'kind', 'text', 'report', 'sources'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        mutationId: { type: 'string', format: 'uuid' },
        kind: { type: 'string', enum: ['user-decision'] },
        text: { type: 'string' },
        report: ref('ChatBinding'),
        sources: { type: 'array', maxItems: 32, items: ref('ChatSource') },
      },
    },
    ChatHistoryResponse: {
      allOf: [
        ref('ChatBinding'),
        {
          type: 'object',
          additionalProperties: false,
          required: ['epoch', 'revision', 'turns', 'decisions', 'pending', 'retention'],
          properties: {
            epoch: { type: 'string', format: 'uuid' },
            revision: { type: 'integer', minimum: 0 },
            turns: { type: 'array', maxItems: 256, items: ref('ChatTurn') },
            decisions: { type: 'array', maxItems: 128, items: ref('ChatDecision') },
            pending: {
              type: 'object',
              nullable: true,
              additionalProperties: false,
              required: ['turnId', 'state'],
              properties: {
                turnId: { type: 'string', format: 'uuid' },
                state: { type: 'string', enum: ['pending'] },
              },
            },
            retention: { type: 'string' },
          },
        },
      ],
    },
    ChatContext: {
      allOf: [
        ref('ChatBinding'),
        {
          type: 'object',
          additionalProperties: true,
          required: ['epoch', 'revision', 'enabled', 'policyVersion', 'disclosure', 'limits', 'deliveryMode', 'pending'],
          properties: {
            epoch: { type: 'string', format: 'uuid' },
            revision: { type: 'integer', minimum: 0 },
            enabled: { type: 'boolean' },
            policyVersion: { type: 'string', nullable: true },
            requiresSavedConsent: { type: 'boolean' },
            disclosure: { type: 'object', nullable: true, additionalProperties: true },
            requestCostCeilingMicros: { type: 'integer', nullable: true },
            limits: {
              type: 'object',
              additionalProperties: false,
              required: ['questionBytes', 'bodyBytes'],
              properties: {
                questionBytes: { type: 'integer' },
                bodyBytes: { type: 'integer' },
              },
            },
            deliveryMode: { type: 'string', enum: ['completed-response'] },
            pending: { type: 'boolean' },
            findingCount: { type: 'integer' },
            findingCounts: { type: 'object', additionalProperties: true },
            identifierCounts: { type: 'object', additionalProperties: true },
            coverage: { type: 'object', additionalProperties: true },
          },
        },
      ],
    },
    ChatUsage: {
      oneOf: [
        {
          allOf: [
            ref('ChatBinding'),
            {
              type: 'object',
              additionalProperties: true,
              required: ['available', 'admission', 'window', 'user', 'scan', 'reason', 'signals'],
              properties: {
                available: { type: 'boolean', enum: [true] },
                admission: { type: 'object', additionalProperties: true },
                monetaryLimit: { type: 'string' },
                lifetimeBudget: ref('LifetimeBudget'),
                window: {
                  type: 'object',
                  properties: { start: { type: 'integer' }, end: { type: 'integer' } },
                },
                user: { type: 'object', additionalProperties: true },
                scan: { type: 'object', additionalProperties: true },
                reason: { type: 'string' },
                signals: { type: 'array', items: { type: 'object', additionalProperties: true } },
              },
            },
          ],
        },
        {
          allOf: [
            ref('ChatBinding'),
            {
              type: 'object',
              additionalProperties: false,
              required: ['available', 'admission'],
              properties: {
                available: { type: 'boolean', enum: [false] },
                admission: {
                  type: 'object',
                  properties: { status: { type: 'string', enum: ['unavailable'] } },
                },
              },
            },
          ],
        },
      ],
    },
    ChatCompletionResponse: {
      allOf: [
        ref('ChatBinding'),
        {
          type: 'object',
          additionalProperties: true,
          required: ['epoch', 'revision', 'turnId', 'deliveryMode', 'reply', 'usage'],
          properties: {
            epoch: { type: 'string', format: 'uuid' },
            revision: { type: 'integer', minimum: 0 },
            turnId: { type: 'string', format: 'uuid' },
            deliveryMode: { type: 'string', enum: ['completed-response'] },
            reply: ref('ChatReply'),
            usage: ref('ChatReceipt'),
            findingCount: { type: 'integer' },
            findingCounts: { type: 'object', additionalProperties: true },
            identifierCounts: { type: 'object', additionalProperties: true },
            coverage: { type: 'object', additionalProperties: true },
            contextSelection: { type: 'object', additionalProperties: true },
          },
        },
      ],
    },
    SummaryHypothesis: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'text', 'citations'],
      properties: {
        kind: { type: 'string', enum: ['hypothesis'] },
        text: { type: 'string' },
        citations: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string' } },
      },
    },
    SummaryResponse: {
      allOf: [
        ref('ChatBinding'),
        {
          type: 'object',
          additionalProperties: true,
          required: ['hypotheses', 'scannerFacts'],
          properties: {
            hypotheses: { type: 'array', minItems: 1, maxItems: 12, items: ref('SummaryHypothesis') },
            scannerFacts: { type: 'array', items: ref('ChatFinding') },
            findingCount: { type: 'integer' },
            findingCounts: { type: 'object', additionalProperties: true },
            identifierCounts: { type: 'object', additionalProperties: true },
            coverage: { type: 'object', additionalProperties: true },
            contextSelection: {
              type: 'object',
              additionalProperties: false,
              properties: {
                totalFindings: { type: 'integer' },
                selectedFindings: { type: 'integer' },
                omittedFindings: { type: 'integer' },
                strategy: { type: 'string' },
                selectedFindingIds: { type: 'array', items: { type: 'string' } },
              },
            },
            sourceSelection: { type: 'string', enum: ['all'] },
          },
        },
      ],
    },
    LlmSummaryContext: {
      allOf: [
        ref('ChatBinding'),
        {
          type: 'object',
          additionalProperties: true,
          required: ['policyVersion', 'disclosure', 'enabled'],
          properties: {
            policyVersion: { type: 'string', nullable: true },
            disclosure: { type: 'object', nullable: true, additionalProperties: true },
            enabled: { type: 'boolean' },
            unavailableReason: { type: 'string', enum: ['LLM_SUMMARY_UNSUPPORTED_REPORT'] },
            summaryResultRead: { type: 'boolean' },
            findingCount: { type: 'integer' },
            findingCounts: { type: 'object', additionalProperties: true },
            identifierCounts: { type: 'object', additionalProperties: true },
            coverage: { type: 'object', additionalProperties: true },
          },
        },
      ],
    },
    LlmReadiness: {
      allOf: [
        ref('ChatBinding'),
        {
          type: 'object',
          additionalProperties: true,
          required: ['status', 'localReady', 'blockers', 'credential', 'quota', 'history', 'provider', 'generationVerified', 'requiresConsent', 'acceptsCredentials', 'setupAction'],
          properties: {
            status: { type: 'string', enum: ['setup-required', 'locally-configured'] },
            localReady: { type: 'boolean' },
            blockers: { type: 'array', items: { type: 'string' } },
            credential: { type: 'string' },
            quota: { type: 'string', enum: ['available', 'unavailable'] },
            history: { type: 'string', enum: ['available', 'unavailable'] },
            accounting: { type: 'string', enum: ['unavailable', 'configured'] },
            provider: { type: 'object', additionalProperties: true },
            generationVerified: { type: 'boolean', enum: [false] },
            requiresConsent: { type: 'boolean', enum: [true] },
            acceptsCredentials: { type: 'boolean', enum: [false] },
            setupAction: { type: 'string' },
          },
        },
      ],
    },
    LlmUsage: {
      allOf: [
        ref('ChatBinding'),
        {
          type: 'object',
          additionalProperties: true,
          required: ['integrationEnabled', 'quotaEnabled', 'available'],
          properties: {
            integrationEnabled: { type: 'boolean' },
            quotaEnabled: { type: 'boolean' },
            available: { type: 'boolean' },
            reason: { type: 'string', enum: ['unavailable', 'disabled'] },
            admission: { type: 'object', additionalProperties: true },
            lifetimeBudget: ref('LifetimeBudget'),
            monetaryLimit: { type: 'string' },
            window: { type: 'object', additionalProperties: true },
            user: { type: 'object', additionalProperties: true },
            scan: { type: 'object', additionalProperties: true },
            signals: { type: 'array', items: { type: 'object', additionalProperties: true } },
          },
        },
      ],
    },
    TranslationText: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'description'],
      properties: {
        title: { type: 'string', nullable: true },
        description: { type: 'string', nullable: true },
      },
    },
    TranslationSource: {
      type: 'object',
      additionalProperties: false,
      required: ['source', 'provenanceRef', 'language'],
      properties: {
        source: { type: 'string' },
        provenanceRef: { type: 'string' },
        language: { type: 'string', nullable: true },
      },
    },
    TranslationBinding: {
      type: 'object',
      additionalProperties: false,
      required: ['scanId', 'digest', 'platform', 'reportVersion', 'findingId', 'assessmentIndex', 'sourceVersion'],
      properties: {
        scanId: { type: 'string', format: 'uuid' },
        digest: { type: 'string', pattern: '^sha256:[a-f0-9]{64}$' },
        platform: { type: 'string' },
        reportVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        findingId: { type: 'string', pattern: '^vuln-[a-f0-9]{64}$' },
        assessmentIndex: { type: 'integer', minimum: 0, maximum: 15 },
        sourceVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      },
    },
    TranslationRequest: {
      type: 'object',
      additionalProperties: false,
      required: ['reportVersion', 'findingId', 'assessmentIndex', 'sourceVersion', 'targetLanguage', 'consent'],
      properties: {
        reportVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        findingId: { type: 'string', pattern: '^vuln-[a-f0-9]{64}$' },
        assessmentIndex: { type: 'integer', minimum: 0, maximum: 15 },
        sourceVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        targetLanguage: { type: 'string', enum: ['ru'] },
        consent: ref('ConsentAccepted'),
        intent: { type: 'string', enum: ['automatic', 'manual'], default: 'automatic' },
      },
    },
    TranslationContext: {
      allOf: [
        ref('TranslationBinding'),
        {
          type: 'object',
          additionalProperties: false,
          required: ['targetLanguage', 'source', 'enabled', 'policyVersion', 'disclosure'],
          properties: {
            targetLanguage: { type: 'string', enum: ['ru'] },
            source: ref('TranslationSource'),
            enabled: { type: 'boolean' },
            policyVersion: { type: 'string', nullable: true },
            disclosure: { type: 'object', nullable: true, additionalProperties: true },
          },
        },
      ],
    },
    TranslationResponse: {
      allOf: [
        ref('TranslationBinding'),
        {
          type: 'object',
          additionalProperties: false,
          required: ['source', 'translation', 'machineTranslated', 'targetLanguage', 'model', 'provider', 'generatedAt'],
          properties: {
            source: ref('TranslationSource'),
            translation: ref('TranslationText'),
            machineTranslated: { type: 'boolean', enum: [true] },
            targetLanguage: { type: 'string', enum: ['ru'] },
            model: { type: 'string' },
            provider: { type: 'string', enum: ['OpenRouter'] },
            generatedAt: { type: 'string', format: 'date-time' },
          },
        },
      ],
    },
    TranslationReadiness: {
      allOf: [
        ref('ChatBinding'),
        {
          type: 'object',
          additionalProperties: false,
          required: [
            'operation', 'status', 'localReady', 'blockers', 'credential', 'quota', 'history', 'provider',
            'generationVerified', 'requiresConsent', 'acceptsCredentials', 'setupAction',
          ],
          properties: {
            operation: { type: 'string', enum: ['translation'] },
            status: { type: 'string', enum: ['setup-required', 'locally-configured'] },
            localReady: { type: 'boolean' },
            blockers: { type: 'array', items: { type: 'string' } },
            credential: { type: 'string', enum: ['unconfigured', 'missing', 'unsafe', 'metadata-valid'] },
            quota: { type: 'string', enum: ['available', 'unavailable'] },
            history: { type: 'string', enum: ['available', 'unavailable'] },
            provider: { type: 'object', additionalProperties: true },
            generationVerified: { type: 'boolean', enum: [false] },
            requiresConsent: { type: 'boolean', enum: [true] },
            acceptsCredentials: { type: 'boolean', enum: [false] },
            setupAction: { type: 'string', enum: ['operator-public-file-configuration'] },
          },
        },
      ],
    },
  };

  return { schemas, securitySchemes: baseSecurity };
}

export function buildOpenApi(baseContract) {
  const paths = buildPaths(baseContract);
  const { schemas, securitySchemes } = buildSchemas(baseContract);

  return {
    openapi: '3.0.3',
    info: {
      title: 'OCI / VISION — публичный API',
      version: '1.2.0',
      description:
        'Публичный HTTPS API OCI / VISION: аккаунт и сессии (cookie demo_session), сканы публичных образов Docker Hub, архивные сканы, история, GitHub-сканы, ' +
        'ИИ-сводки, чат и перевод выбранных advisory. Документ описывает только маршруты, реально доступные через public-stand.nginx.conf. ' +
        'Внутренний JWT API /api/v1/scans, runtime-маршруты и POST-создание ревью находки намеренно не включены. ' +
        'Мутации требуют точный Origin, совпадающий с AUTH_ORIGIN, JSON-тело и cookie demo_session; Authorization-заголовок браузерными маршрутами не используется.',
    },
    servers: [{ url: '/', description: 'Текущий origin (относительные пути API).' }],
    tags: [
      { name: 'Авторизация и аккаунт', description: 'Регистрация, вход, сессия, настройки отчётов, согласия и восстановление пароля.' },
      { name: 'Сканы образов', description: 'Поиск и проверка публичных образов Docker Hub, запуск сканов, статусы, отчёты и SSE-события.' },
      { name: 'Архивные сканы', description: 'Загрузка Docker-архивов и отчёты локальных проверок.' },
      { name: 'История сканов', description: 'Единая история сканов образов и GitHub-сканов.' },
      { name: 'GitHub-сканы', description: 'Сканирование коммитов GitHub, разбор находок и ИИ-чат по исходному отчёту.' },
      { name: 'ИИ и переводы', description: 'Контекст, готовность, сводки, чат и перевод выбранных advisory для сканов образов.' },
    ],
    paths,
    components: {
      securitySchemes,
      headers: {
        NoStore: {
          description: 'Ответ нельзя кэшировать.',
          required: true,
          schema: { type: 'string', enum: ['no-store'] },
        },
      },
      parameters: {
        OriginHeader: {
          name: 'Origin',
          in: 'header',
          required: true,
          description: 'Должен точно совпадать с AUTH_ORIGIN (для публичного стенда https://diplomchik-doker.ru); иначе 403 INVALID_ORIGIN.',
          schema: { type: 'string', example: 'https://diplomchik-doker.ru' },
        },
        ArchiveSubjectHeader: {
          name: 'X-Archive-Subject',
          in: 'header',
          required: true,
          description: 'Идентификатор субъекта текущей сессии (совпадает с User.id); иначе 403 SCAN_ACCESS_DENIED.',
          schema: { type: 'string' },
        },
        ScanId: {
          name: 'scanId',
          in: 'path',
          required: true,
          description: 'UUID скана (нижний регистр hex).',
          schema: { type: 'string', format: 'uuid', pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' },
        },
        ScanIdV4: {
          name: 'scanId',
          in: 'path',
          required: true,
          description: 'UUID v4 скана (нижний регистр hex).',
          schema: { type: 'string', format: 'uuid', pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' },
        },
        ReviewFindingId: {
          name: 'findingId',
          in: 'path',
          required: true,
          description: 'Идентификатор уязвимости формата vuln-<64 hex>.',
          schema: { type: 'string', pattern: '^vuln-[a-f0-9]{64}$' },
        },
        GithubFindingId: {
          name: 'findingId',
          in: 'path',
          required: true,
          description: 'Селектор находки GitHub: advisory-1..advisory-999 или advisory-all.',
          schema: { type: 'string', pattern: '^(?:advisory-[1-9][0-9]{0,2}|advisory-all)$' },
        },
      },
      schemas,
    },
  };
}
