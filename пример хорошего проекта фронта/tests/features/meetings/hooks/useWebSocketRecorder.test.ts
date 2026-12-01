type UseStateSetter<T> = (value: T) => void;

jest.mock('react', () => ({
  useState: <T>(initialValue: T): [T, UseStateSetter<T>] => {
    let state = initialValue;
    const setState: UseStateSetter<T> = (nextValue) => {
      state = nextValue;
    };
    return [state, setState];
  },
  useRef: <T>(initialValue: T) => ({ current: initialValue }),
  useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('sonner', () => ({
  toast: {
    error: jest.fn(),
    success: jest.fn(),
  },
}));

const useAuthStoreMock = Object.assign(jest.fn(), {
  getState: () => ({ access_token: 'token-42' }),
});

jest.mock('@/features/auth', () => ({
  useAuthStore: useAuthStoreMock,
}));

const buildMeetingRecorderWsUrlMock = jest.fn(
  (meetingId: string, accessToken?: string | null) =>
    `wss://ws.example.test/ws/meeting/${encodeURIComponent(meetingId)}/record/?access_token=${accessToken ?? ''}`,
);

jest.mock('@/features/meetings/media/model/modules/meeting-recorder-ws-url', () => ({
  buildMeetingRecorderWsUrl: (meetingId: string, accessToken?: string | null) =>
    buildMeetingRecorderWsUrlMock(meetingId, accessToken),
}));

import { useWebSocketRecorder } from '@/features/meetings/media/model/hooks/use-web-socket-recorder';

type SocketHandler<T> = ((event: T) => void | Promise<void>) | null;

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  static instances: MockWebSocket[] = [];

  readonly url: string;
  readyState = MockWebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: SocketHandler<{ data: string }> = null;
  onerror: SocketHandler<unknown> = null;
  onclose: (() => void) | null = null;
  sentPayloads: unknown[] = [];

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(payload: unknown) {
    this.sentPayloads.push(payload);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
  }

  async emitMessage(payload: unknown) {
    await this.onmessage?.({ data: JSON.stringify(payload) });
  }

  emitError(payload: unknown) {
    this.onerror?.(payload);
  }
}

type MockBlobEvent = {
  data: Blob;
};

type TestMediaStream = MediaStream & {
  setVideoSettings: (settings: MediaTrackSettings) => void;
};

class MockMediaRecorder {
  static instances: MockMediaRecorder[] = [];
  static isTypeSupported = jest.fn(() => true);

  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((event: MockBlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;
  mimeType = '';
  startCallArg: number | undefined = undefined;

  constructor(_stream: MediaStream, options?: MediaRecorderOptions) {
    this.mimeType = options?.mimeType ?? '';
    MockMediaRecorder.instances.push(this);
  }

  start(timeslice?: number) {
    this.state = 'recording';
    this.startCallArg = timeslice;
  }

  stop() {
    this.state = 'inactive';
  }

  emitData(chunk: Blob) {
    this.ondataavailable?.({ data: chunk });
  }

  emitStop() {
    this.onstop?.();
  }
}

const createMediaStream = (initialSettings: MediaTrackSettings = {}): TestMediaStream => {
  let settings = initialSettings;
  const videoTrack = {
    getSettings: jest.fn(() => settings),
  };

  return {
    getVideoTracks: () => [videoTrack],
    getAudioTracks: () => [],
    getTracks: () => [videoTrack],
    setVideoSettings: (nextSettings: MediaTrackSettings) => {
      settings = { ...settings, ...nextSettings };
    },
  } as unknown as TestMediaStream;
};

const getJsonPayloads = (socket: MockWebSocket): Array<Record<string, unknown>> =>
  socket.sentPayloads
    .filter((payload): payload is string => typeof payload === 'string')
    .map((payload) => JSON.parse(payload) as Record<string, unknown>);

const originalWebSocket = globalThis.WebSocket;
const originalMediaRecorder = globalThis.MediaRecorder;

beforeAll(() => {
  Object.defineProperty(globalThis, 'WebSocket', {
    value: MockWebSocket,
    configurable: true,
    writable: true,
  });

  Object.defineProperty(globalThis, 'MediaRecorder', {
    value: MockMediaRecorder,
    configurable: true,
    writable: true,
  });
});

afterAll(() => {
  Object.defineProperty(globalThis, 'WebSocket', {
    value: originalWebSocket,
    configurable: true,
    writable: true,
  });

  Object.defineProperty(globalThis, 'MediaRecorder', {
    value: originalMediaRecorder,
    configurable: true,
    writable: true,
  });
});

beforeEach(() => {
  jest.useRealTimers();
  MockWebSocket.instances = [];
  MockMediaRecorder.instances = [];
  MockMediaRecorder.isTypeSupported.mockClear();
  buildMeetingRecorderWsUrlMock.mockClear();
  jest.clearAllMocks();
});

let consoleErrorSpy: jest.SpyInstance;

beforeEach(() => {
  consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
});

describe('useWebSocketRecorder', () => {
  it('uses WS builder and keeps server_init/handshake/header/chunk/finalize flow to idle', async () => {
    const onError = jest.fn();
    const onStatusChange = jest.fn();

    const recorder = useWebSocketRecorder({ onError, onStatusChange });
    await recorder.startRecording(
      createMediaStream({ width: 1280, height: 720, frameRate: 30 }),
      'meeting id/42',
    );

    expect(buildMeetingRecorderWsUrlMock).toHaveBeenCalledWith('meeting id/42', 'token-42');
    expect(MockWebSocket.instances).toHaveLength(1);

    const socket = MockWebSocket.instances[0];

    await socket.emitMessage({
      type: 'server_init',
      track: 'av',
      is_finalized: false,
    });

    await socket.emitMessage({
      type: 'ack',
      event: 'client_ready',
    });

    const mediaRecorder = MockMediaRecorder.instances[0];
    expect(mediaRecorder).toBeDefined();
    expect(mediaRecorder.startCallArg).toBeUndefined();

    await socket.emitMessage({
      type: 'header_ack',
      stream_id: 0,
    });
    expect(mediaRecorder.startCallArg).toBe(1000);

    const firstChunk = new Blob(['first-chunk']);
    mediaRecorder.emitData(firstChunk);
    await socket.emitMessage({ type: 'ready', seq: 0, stream_id: 0 });
    await socket.emitMessage({
      type: 'ack',
      ok: true,
      seq: 0,
      stream_id: 0,
      bytes: firstChunk.size,
      duplicate: false,
    });

    recorder.stopRecording();

    const finalChunk = new Blob(['final-chunk']);
    mediaRecorder.emitData(finalChunk);
    await socket.emitMessage({ type: 'ready', seq: 1, stream_id: 0 });
    await socket.emitMessage({
      type: 'ack',
      ok: true,
      seq: 1,
      stream_id: 0,
      bytes: finalChunk.size,
      duplicate: false,
    });
    await socket.emitMessage({ type: 'finalize', ok: true, meeting_id: 'meeting id/42' });

    const jsonPayloads = getJsonPayloads(socket);

    expect(jsonPayloads).toContainEqual({ type: 'client_ready' });
    expect(jsonPayloads).toContainEqual({
      type: 'header',
      video_mime: 'video/webm',
      audio_mime: 'audio/webm',
      timeslice_ms: 1000,
      codec: 'vp8',
    });
    expect(jsonPayloads).toContainEqual({ type: 'chunk', seq: 0 });
    expect(jsonPayloads).toContainEqual({ type: 'chunk', seq: 1 });
    expect(jsonPayloads).toContainEqual({ type: 'finalize' });

    const blobPayloads = socket.sentPayloads.filter((payload): payload is Blob => payload instanceof Blob);
    expect(blobPayloads.map((payload) => payload.size)).toEqual([firstChunk.size, finalChunk.size]);

    expect(onStatusChange.mock.calls.map(([status]) => status)).toEqual([
      'connecting',
      'recording',
      'stopping',
      'idle',
    ]);
    expect(onError).not.toHaveBeenCalled();
  });

  it('sends finalize when recorder stops without a final non-empty chunk', async () => {
    const onError = jest.fn();
    const onStatusChange = jest.fn();

    const recorder = useWebSocketRecorder({ onError, onStatusChange });
    await recorder.startRecording({} as MediaStream, 'meeting-42');

    const socket = MockWebSocket.instances[0];

    await socket.emitMessage({
      type: 'server_init',
      track: 'av',
      is_finalized: false,
    });
    await socket.emitMessage({
      type: 'ack',
      event: 'client_ready',
    });
    await socket.emitMessage({
      type: 'header_ack',
      stream_id: 0,
    });

    const mediaRecorder = MockMediaRecorder.instances[0];
    recorder.stopRecording();
    mediaRecorder.emitStop();

    await socket.emitMessage({ type: 'finalize', ok: true, meeting_id: 'meeting-42' });

    const jsonPayloads = socket.sentPayloads
      .filter((payload): payload is string => typeof payload === 'string')
      .map((payload) => JSON.parse(payload) as Record<string, unknown>);

    expect(jsonPayloads).toContainEqual({ type: 'finalize' });
    expect(onStatusChange.mock.calls.map(([status]) => status)).toEqual([
      'connecting',
      'recording',
      'stopping',
      'idle',
    ]);
    expect(onError).not.toHaveBeenCalled();
  });

  it('switches to error when URL builder fails', async () => {
    buildMeetingRecorderWsUrlMock.mockImplementationOnce(() => {
      throw new Error('WS_BASE_URL is not configured');
    });

    const onError = jest.fn();
    const onStatusChange = jest.fn();
    const recorder = useWebSocketRecorder({ onError, onStatusChange });

    await recorder.startRecording({} as MediaStream, 'meeting-42');

    expect(MockWebSocket.instances).toHaveLength(0);
    expect(onStatusChange.mock.calls.map(([status]) => status)).toEqual(['connecting', 'error']);
    expect(onError).toHaveBeenCalledWith('recording.errors.connection_error');
  });

  it('masks token in websocket error logs while keeping debug context', async () => {
    const onError = jest.fn();
    const recorder = useWebSocketRecorder({ onError, onStatusChange: jest.fn() });

    await recorder.startRecording(createMediaStream(), 'meeting-42');
    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    socket.emitError({
      type: 'error',
      target: {
        url: socket.url,
        readyState: MockWebSocket.CONNECTING,
      },
    });

    const errorCall = consoleErrorSpy.mock.calls.find(([label]) => label === '[WS Recorder] Error');
    expect(errorCall).toBeDefined();

    const serializedContext = JSON.stringify(errorCall?.[1]);
    expect(serializedContext).toContain('access_token=***');
    expect(serializedContext).toContain('"readyState":0');
    expect(serializedContext).not.toContain('token-42');
    expect(onError).toHaveBeenCalledWith('recording.errors.connection_error');
  });

  it('retries header while waiting for header_ack and starts only after ack', async () => {
    jest.useFakeTimers();
    const onError = jest.fn();
    const recorder = useWebSocketRecorder({ onError, onStatusChange: jest.fn() });

    await recorder.startRecording(
      createMediaStream({ width: 1280, height: 720, frameRate: 30 }),
      'meeting-42',
    );
    const socket = MockWebSocket.instances[0];

    socket.emitMessage({ type: 'server_init', track: 'av', is_finalized: false });
    socket.emitMessage({ type: 'ack', event: 'client_ready' });

    expect(getJsonPayloads(socket).filter((payload) => payload.type === 'header')).toHaveLength(1);
    expect(MockMediaRecorder.instances[0].startCallArg).toBeUndefined();

    jest.advanceTimersByTime(5000);
    expect(getJsonPayloads(socket).filter((payload) => payload.type === 'header')).toHaveLength(2);

    socket.emitMessage({ type: 'header_ack', stream_id: 1 });
    expect(MockMediaRecorder.instances[0].startCallArg).toBe(1000);
    expect(onError).not.toHaveBeenCalled();

    recorder.stopRecording();
    MockMediaRecorder.instances[0].emitStop();
    socket.emitMessage({ type: 'finalize', ok: true, meeting_id: 'meeting-42' });
  });

  it('does not shift queued chunk when ready metadata does not match current seq and stream', async () => {
    const onError = jest.fn();
    const recorder = useWebSocketRecorder({ onError, onStatusChange: jest.fn() });

    await recorder.startRecording(
      createMediaStream({ width: 1280, height: 720, frameRate: 30 }),
      'meeting-42',
    );
    const socket = MockWebSocket.instances[0];

    socket.emitMessage({ type: 'server_init', track: 'av', is_finalized: false });
    socket.emitMessage({ type: 'ack', event: 'client_ready' });
    socket.emitMessage({ type: 'header_ack', stream_id: 0 });

    const firstChunk = new Blob(['first-chunk']);
    MockMediaRecorder.instances[0].emitData(firstChunk);
    socket.emitMessage({ type: 'ready', seq: 1, stream_id: 0 });

    expect(onError).toHaveBeenCalledWith('invalid ready');
    expect(socket.sentPayloads).not.toContain(firstChunk);
  });

  it('retries chunk meta with the same seq when ready times out', async () => {
    jest.useFakeTimers();
    const onError = jest.fn();
    const recorder = useWebSocketRecorder({ onError, onStatusChange: jest.fn() });

    await recorder.startRecording(
      createMediaStream({ width: 1280, height: 720, frameRate: 30 }),
      'meeting-42',
    );
    const socket = MockWebSocket.instances[0];

    socket.emitMessage({ type: 'server_init', track: 'av', is_finalized: false });
    socket.emitMessage({ type: 'ack', event: 'client_ready' });
    socket.emitMessage({ type: 'header_ack', stream_id: 0 });

    const firstChunk = new Blob(['first-chunk']);
    MockMediaRecorder.instances[0].emitData(firstChunk);

    expect(
      getJsonPayloads(socket).filter((payload) => payload.type === 'chunk' && payload.seq === 0),
    ).toHaveLength(1);

    jest.advanceTimersByTime(5000);
    expect(
      getJsonPayloads(socket).filter((payload) => payload.type === 'chunk' && payload.seq === 0),
    ).toHaveLength(2);

    socket.emitMessage({ type: 'ready', seq: 0, stream_id: 0 });
    socket.emitMessage({
      type: 'ack',
      ok: true,
      seq: 0,
      stream_id: 0,
      bytes: firstChunk.size,
      duplicate: false,
    });

    expect(socket.sentPayloads).toContain(firstChunk);
    expect(onError).not.toHaveBeenCalled();

    recorder.stopRecording();
    MockMediaRecorder.instances[0].emitStop();
    socket.emitMessage({ type: 'finalize', ok: true, meeting_id: 'meeting-42' });
  });

  it('rotates stream by sending a new header after video settings change', async () => {
    jest.useFakeTimers();
    const onError = jest.fn();
    const stream = createMediaStream({ width: 1280, height: 720, frameRate: 30 });
    const recorder = useWebSocketRecorder({ onError, onStatusChange: jest.fn() });

    await recorder.startRecording(stream, 'meeting-42');
    const socket = MockWebSocket.instances[0];

    socket.emitMessage({ type: 'server_init', track: 'av', is_finalized: false });
    socket.emitMessage({ type: 'ack', event: 'client_ready' });
    socket.emitMessage({ type: 'header_ack', stream_id: 0 });

    const firstMediaRecorder = MockMediaRecorder.instances[0];
    expect(firstMediaRecorder.startCallArg).toBe(1000);

    stream.setVideoSettings({ width: 1920, height: 1080, frameRate: 30 });
    jest.advanceTimersByTime(1000);
    firstMediaRecorder.emitStop();

    expect(MockMediaRecorder.instances).toHaveLength(2);
    expect(getJsonPayloads(socket).filter((payload) => payload.type === 'header')).toHaveLength(2);

    const secondMediaRecorder = MockMediaRecorder.instances[1];
    expect(secondMediaRecorder.startCallArg).toBeUndefined();

    socket.emitMessage({ type: 'header_ack', stream_id: 1 });
    expect(secondMediaRecorder.startCallArg).toBe(1000);
    expect(onError).not.toHaveBeenCalled();

    recorder.stopRecording();
    secondMediaRecorder.emitStop();
    socket.emitMessage({ type: 'finalize', ok: true, meeting_id: 'meeting-42' });
  });
});
