import {
  buildAiChatSendRequestBody,
  normalizeAiChatThreadId,
  resolveAiChatResponseThreadTargets,
  resolveIncomingDoneThreadTransition,
} from '@/features/ai-chat/model/transport/thread-flow';
import {
  completeAiChatForcedThreadSession,
  createAiChatSessionState,
  prepareAiChatContextChange,
  prepareAiChatNewThreadSession,
  prepareAiChatThreadSelection,
  rememberAiChatLastUserMessage,
} from '@/features/ai-chat/model/store/session-machine/chat-session-machine';

describe('ai-chat chat-thread-flow helpers', () => {
  it('normalizes thread id values safely', () => {
    expect(normalizeAiChatThreadId('  thread-1  ')).toBe('thread-1');
    expect(normalizeAiChatThreadId('   ')).toBeNull();
    expect(normalizeAiChatThreadId(null)).toBeNull();
  });

  it('builds send request body with optional thread id forwarding', () => {
    expect(
      buildAiChatSendRequestBody({
        meetingId: 'meeting-1',
        projectId: null,
        tenantId: 'tenant-1',
        userId: 'user-1',
        message: 'hello',
        threadId: ' thread-1 ',
      }),
    ).toEqual({
      meeting_id: 'meeting-1',
      project_id: undefined,
      tenant_id: 'tenant-1',
      user_id: 'user-1',
      message: 'hello',
      thread_id: 'thread-1',
    });

    expect(
      buildAiChatSendRequestBody({
        meetingId: 'meeting-1',
        projectId: 'project-1',
        tenantId: 'tenant-1',
        userId: 'user-1',
        message: 'hello',
        threadId: 'thread-1',
        withoutThreadId: true,
      }),
    ).toEqual({
      meeting_id: 'meeting-1',
      project_id: 'project-1',
      tenant_id: 'tenant-1',
      user_id: 'user-1',
      message: 'hello',
    });

    expect(
      buildAiChatSendRequestBody({
        meetingId: null,
        projectId: 'project-1',
        tenantId: 'tenant-1',
        userId: 'user-1',
        message: 'project scoped',
        threadId: null,
      }),
    ).toEqual({
      meeting_id: null,
      project_id: 'project-1',
      tenant_id: 'tenant-1',
      user_id: 'user-1',
      message: 'project scoped',
    });
  });

  it('resolves response thread targets for normal and forced thread flows', () => {
    expect(
      resolveAiChatResponseThreadTargets({
        response: {
          thread_id: 'thread-next',
          assistant_message_id: 'assistant-1',
          user_message_id: 'user-1',
          status: 'queued',
        },
        currentThreadId: 'thread-current',
        originThreadId: null,
        forceNewThread: false,
      }),
    ).toEqual({
      nextStateThreadId: 'thread-next',
      socketThreadId: 'thread-next',
    });

    expect(
      resolveAiChatResponseThreadTargets({
        response: {
          thread_id: 'thread-origin',
          assistant_message_id: 'assistant-1',
          user_message_id: 'user-1',
          status: 'queued',
        },
        currentThreadId: 'thread-current',
        originThreadId: 'thread-origin',
        forceNewThread: true,
      }),
    ).toEqual({
      nextStateThreadId: null,
      socketThreadId: 'thread-origin',
    });
  });

  it('resolves incoming done transition for forced and non-forced flows', () => {
    expect(
      resolveIncomingDoneThreadTransition({
        incomingThreadId: 'thread-next',
        currentThreadId: 'thread-current',
        originThreadId: 'thread-origin',
        forceNewThread: true,
      }),
    ).toEqual({
      nextThreadId: 'thread-next',
      shouldCompleteForcedThread: true,
    });

    expect(
      resolveIncomingDoneThreadTransition({
        incomingThreadId: 'thread-origin',
        currentThreadId: 'thread-current',
        originThreadId: 'thread-origin',
        forceNewThread: true,
      }),
    ).toEqual({
      nextThreadId: null,
      shouldCompleteForcedThread: false,
    });

    expect(
      resolveIncomingDoneThreadTransition({
        incomingThreadId: 'thread-current',
        currentThreadId: 'thread-current',
        originThreadId: null,
        forceNewThread: false,
      }),
    ).toEqual({
      nextThreadId: 'thread-current',
      shouldCompleteForcedThread: false,
    });

    expect(
      resolveIncomingDoneThreadTransition({
        incomingThreadId: 'thread-other',
        currentThreadId: 'thread-current',
        originThreadId: null,
        forceNewThread: false,
      }),
    ).toEqual({
      nextThreadId: null,
      shouldCompleteForcedThread: false,
    });
  });

  it('tracks session lifecycle flags in one bounded state owner', () => {
    let session = createAiChatSessionState();

    session = rememberAiChatLastUserMessage(session, 'hello');
    expect(session.lastUserMessage).toBe('hello');

    session = prepareAiChatContextChange(session);
    expect(session).toMatchObject({
      lastUserMessage: null,
      userSelectedThread: false,
      sessionVersion: 1,
      forceNewThread: false,
      newChatOriginThreadId: null,
    });

    session = prepareAiChatNewThreadSession(session, 'thread-current');
    expect(session).toMatchObject({
      userSelectedThread: true,
      sessionVersion: 2,
      forceNewThread: true,
      newChatOriginThreadId: 'thread-current',
    });

    session = completeAiChatForcedThreadSession(session);
    expect(session.forceNewThread).toBe(false);
    expect(session.newChatOriginThreadId).toBeNull();

    session = prepareAiChatThreadSelection(session);
    expect(session).toMatchObject({
      userSelectedThread: true,
      sessionVersion: 3,
      forceNewThread: false,
      newChatOriginThreadId: null,
    });
  });
});
