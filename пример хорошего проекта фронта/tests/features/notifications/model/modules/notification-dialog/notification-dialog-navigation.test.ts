import { navigateToNotificationContext } from '@/features/notifications/model/modules/notification-dialog/notification-dialog-navigation';

type WindowLike = {
  location: {
    origin: string;
    assign: (url: string) => void;
  };
};

const originalWindow = (globalThis as { window?: unknown }).window;

const setWindowMock = (windowMock: WindowLike) => {
  Object.defineProperty(globalThis, 'window', {
    value: windowMock,
    configurable: true,
    writable: true,
  });
};

const restoreWindow = () => {
  if (originalWindow === undefined) {
    Reflect.deleteProperty(globalThis, 'window');
    return;
  }

  Object.defineProperty(globalThis, 'window', {
    value: originalWindow,
    configurable: true,
    writable: true,
  });
};

afterEach(() => {
  restoreWindow();
});

describe('notification-dialog-navigation', () => {
  it('returns false for empty context URL', () => {
    const navigate = jest.fn();

    const result = navigateToNotificationContext(navigate, '   ');

    expect(result).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('navigates by local path when window is unavailable', () => {
    Reflect.deleteProperty(globalThis, 'window');
    const navigate = jest.fn();

    const result = navigateToNotificationContext(navigate, 'projects/42', {
      targetCommentId: 'comment-1',
      targetReplyToId: 'reply-1',
    });

    expect(result).toBe(true);
    expect(navigate).toHaveBeenCalledWith(
      '/projects/42?targetCommentId=comment-1&targetReplyToId=reply-1',
    );
  });

  it('uses router navigation for same-origin absolute URLs', () => {
    const assign = jest.fn();
    setWindowMock({
      location: {
        origin: 'https://app.example.test',
        assign,
      },
    });
    const navigate = jest.fn();

    const result = navigateToNotificationContext(
      navigate,
      'https://app.example.test/projects/7?tab=users#members',
      {
        targetCommentId: 'comment-7',
      },
    );

    expect(result).toBe(true);
    expect(assign).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/projects/7?tab=users&targetCommentId=comment-7#members');
  });

  it('redirects via window.location.assign for external URLs', () => {
    const assign = jest.fn();
    setWindowMock({
      location: {
        origin: 'https://app.example.test',
        assign,
      },
    });
    const navigate = jest.fn();

    const result = navigateToNotificationContext(
      navigate,
      'https://external.example.test/projects/8',
    );

    expect(result).toBe(true);
    expect(assign).toHaveBeenCalledWith('https://external.example.test/projects/8');
    expect(navigate).not.toHaveBeenCalled();
  });
});
