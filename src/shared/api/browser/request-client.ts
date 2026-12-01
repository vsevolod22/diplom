export type RequestConfig<TData = unknown> = {
  method?: string;
  url?: string;
  params?: unknown;
  data?: TData;
  headers?: HeadersInit;
  signal?: AbortSignal;
};

export type ResponseConfig<TData = unknown> = {
  data: TData;
  status: number;
  statusText: string;
  headers: Headers;
};

export type ResponseErrorConfig<TError = unknown> = TError;

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Kubb passes an error type; Promise types only the resolved envelope.
export type Client = <TData = unknown, _TError = unknown, TRequestData = unknown>(
  config: RequestConfig<TRequestData>,
) => Promise<ResponseConfig<TData>>;

// Kubb uses this default if a caller omits its session-bound client.
const requestClient: Client = async () => {
  throw new Error('Browser API requires an explicit session-bound client');
};

export default requestClient;
