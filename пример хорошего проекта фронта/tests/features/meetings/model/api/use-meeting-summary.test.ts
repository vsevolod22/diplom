const useQueryMock = jest.fn();
const kubbAuthRequestClientMock = jest.fn();
const parseApiErrorMock = jest.fn();
const formatErrorMessageMock = jest.fn((detail: unknown) =>
  typeof detail === 'string' ? `formatted:${detail}` : undefined,
);

jest.mock('@tanstack/react-query', () => ({
  queryOptions: (options: unknown) => options,
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: (...args: unknown[]) => kubbAuthRequestClientMock(...args),
}));

jest.mock('@/shared/api/parse-api-error', () => ({
  parseApiError: (...args: unknown[]) => parseApiErrorMock(...args),
}));

jest.mock('@/features/auth', () => ({
  formatErrorMessage: (...args: unknown[]) => formatErrorMessageMock(...args),
}));

import {
  selectMeetingSummaryResponse,
  useMeetingSummary,
} from '@/features/meetings/core/model/api/use-meeting-summary';
import type { MeetingSummaryResponse } from '@/features/meetings/core/model/types/meeting-summary.types';

type QueryStateLike = {
  data?: unknown;
  error?: unknown;
  fetchFailureReason?: unknown;
};

type QueryResultLike = {
  data?: unknown;
  error?: unknown;
  failureReason?: unknown;
  fetchFailureReason?: unknown;
  isLoading: boolean;
  isFetching: boolean;
  isSuccess: boolean;
  refetch: jest.Mock;
  state?: QueryStateLike;
};

type UseQueryOptionsLike = {
  retry: (failureCount: number, error: unknown) => boolean;
  refetchInterval: (query: { state: QueryStateLike }) => number | false;
  select?: (data: unknown) => unknown;
};

const createQueryResult = (overrides: Partial<QueryResultLike> = {}): QueryResultLike => ({
  data: undefined,
  error: null,
  failureReason: null,
  fetchFailureReason: null,
  isLoading: false,
  isFetching: false,
  isSuccess: false,
  refetch: jest.fn(),
  state: {
    data: undefined,
    error: null,
    fetchFailureReason: null,
  },
  ...overrides,
});

const getUseQueryOptions = (): UseQueryOptionsLike => {
  const options = useQueryMock.mock.calls[0]?.[0] as UseQueryOptionsLike | undefined;
  if (!options) {
    throw new Error('Expected useQuery to be called with options');
  }
  return options;
};

const createSummary = (overrides: Partial<MeetingSummaryResponse>): MeetingSummaryResponse => ({
  contain: 'text',
  summary: 'summary',
  to_do: [],
  transcribe: [],
  is_finish: false,
  summary_status: 'processing',
  progress_stage: 'transcribe',
  progress_stages: [],
  overall_progress: 10,
  http_status: 200,
  ...overrides,
});

const createSummaryQueryData = (summary: MeetingSummaryResponse, status = 200) => ({
  data: summary,
  status,
  statusText: status === 200 ? 'OK' : 'Too Early',
  headers: new Headers(),
});

describe('TASK-024 useMeetingSummary error parsing without any casts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    parseApiErrorMock.mockReturnValue({});
    formatErrorMessageMock.mockImplementation((detail: unknown) =>
      typeof detail === 'string' ? `formatted:${detail}` : undefined,
    );
  });

  it('keeps pending state for unfinished summary payload', () => {
    useQueryMock.mockReturnValue(
      createQueryResult({
        data: createSummary({ is_finish: false, summary_status: 'processing', http_status: 200 }),
        isSuccess: true,
      }),
    );

    const result = useMeetingSummary({ meetingId: 'meeting-1' });

    expect(result.isProcessing).toBe(true);
    expect(result.isFinished).toBe(false);
    expect(result.isLoading).toBe(true);
    expect(result.isError).toBe(false);
  });

  it('keeps ready state for finished summary payload', () => {
    useQueryMock.mockReturnValue(
      createQueryResult({
        data: createSummary({ is_finish: true, summary_status: 'done', progress_stage: 'done', overall_progress: 100 }),
        isSuccess: true,
      }),
    );

    const result = useMeetingSummary({ meetingId: 'meeting-1' });

    expect(result.isFinished).toBe(true);
    expect(result.isProcessing).toBe(false);
    expect(result.isLoading).toBe(false);
    expect(result.isError).toBe(false);
  });

  it('unwraps raw response payload before resolving finished partial status', () => {
    const rawSummary = createSummary({
      contain: '',
      summary: '',
      transcribe: [{ chunk_number: 0, texts: [] }],
      is_finish: true,
      summary_status: 'partial',
      progress_stage: 'done',
      overall_progress: 100,
      status: null,
    });

    const selected = selectMeetingSummaryResponse(createSummaryQueryData(rawSummary));

    expect(selected).toMatchObject({
      contain: '',
      summary: '',
      is_finish: true,
      summary_status: 'partial',
      progress_stage: 'done',
      overall_progress: 100,
      http_status: 200,
    });
  });

  it('stops polling for finished partial payloads wrapped in response config', () => {
    const rawSummary = createSummary({
      contain: '',
      summary: '',
      transcribe: [{ chunk_number: 0, texts: [] }],
      is_finish: true,
      summary_status: 'partial',
      progress_stage: 'done',
      overall_progress: 100,
      status: null,
    });
    const rawQueryData = createSummaryQueryData(rawSummary);

    useQueryMock.mockImplementation((options: UseQueryOptionsLike) =>
      createQueryResult({
        data: options.select?.(rawQueryData),
        isSuccess: true,
        state: {
          data: rawQueryData,
          error: null,
          fetchFailureReason: null,
        },
      }),
    );

    const result = useMeetingSummary({ meetingId: 'meeting-1' });
    const options = getUseQueryOptions();

    expect(result.isFinished).toBe(true);
    expect(result.isProcessing).toBe(false);
    expect(
      options.refetchInterval({
        state: {
          data: rawQueryData,
          error: null,
          fetchFailureReason: null,
        },
      }),
    ).toBe(false);
  });

  it('builds error message from parsed error detail in error state', () => {
    const rawError = { response: { status: 500 }, detail: 'Server exploded' };
    parseApiErrorMock.mockReturnValue({
      status: 500,
      detail: 'Server exploded',
      message: 'Server exploded',
    });
    useQueryMock.mockReturnValue(
      createQueryResult({
        error: rawError,
      }),
    );

    const result = useMeetingSummary({ meetingId: 'meeting-1' });

    expect(parseApiErrorMock).toHaveBeenCalledWith(rawError);
    expect(formatErrorMessageMock).toHaveBeenCalledWith('Server exploded');
    expect(result.isError).toBe(true);
    expect(result.isTooEarly).toBe(false);
    expect(result.errorMessage).toBe('formatted:Server exploded');
  });

  it('treats detail.code=425 as too-early even when parser has no status', () => {
    const rawError = { detail: { code: '425', message: 'still processing' } };
    parseApiErrorMock.mockReturnValue({});
    useQueryMock.mockReturnValue(
      createQueryResult({
        error: rawError,
      }),
    );

    const result = useMeetingSummary({ meetingId: 'meeting-1' });

    expect(result.isTooEarly).toBe(true);
    expect(result.isError).toBe(false);
    expect(result.isProcessing).toBe(true);
    expect(result.isLoading).toBe(true);
    expect(formatErrorMessageMock).not.toHaveBeenCalled();
  });

  it('keeps retry behavior: retry only for too-early errors', () => {
    const tooEarlyError = { detail: 'processing' };
    const genericError = { detail: 'internal' };
    parseApiErrorMock.mockImplementation((error: unknown) => {
      if (error === tooEarlyError) {
        return { status: 425, detail: 'processing' };
      }
      if (error === genericError) {
        return { status: 500, detail: 'internal' };
      }
      return {};
    });
    useQueryMock.mockReturnValue(createQueryResult());

    useMeetingSummary({ meetingId: 'meeting-1' });
    const options = getUseQueryOptions();

    expect(options.retry(1, tooEarlyError)).toBe(true);
    expect(options.retry(1, genericError)).toBe(false);
  });
});
