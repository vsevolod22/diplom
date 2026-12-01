import { adaptNotificationEntity } from '../../../../src/features/notifications/model/notification-dialog-adapter';

describe('notification-dialog-adapter', () => {
  it('extracts actor presentation from actorInfo and sanitizes avatar url', () => {
    const result = adaptNotificationEntity({
      id: 'notification-1',
      eventKey: 'comment.created',
      type: 'info',
      status: 'unread',
      title: 'Title',
      body: 'Body',
      createdAt: '2026-03-02T00:00:00.000Z',
      actorInfo: {
        full_name: 'Alice Doe',
        image_url: 'https:/cdn.example.com/avatar.png',
      },
    });

    expect(result).toMatchObject({
      eventKey: 'comment.created',
      actorName: 'Alice Doe',
      actorInitials: 'AD',
      actorAvatarUrl: 'https://cdn.example.com/avatar.png',
    });
  });

  it('keeps actor presentation empty when actorInfo is missing', () => {
    const result = adaptNotificationEntity({
      id: 'notification-2',
      eventKey: 'project.deleted',
      type: 'action',
      status: 'unread',
      title: 'Title',
      body: 'Body',
      createdAt: '2026-03-02T00:00:00.000Z',
    });

    expect(result).toMatchObject({
      eventKey: 'project.deleted',
      actorName: null,
      actorInitials: null,
      actorAvatarUrl: null,
    });
  });

  it('keeps comment mention eventKey intact for downstream mention styling', () => {
    const result = adaptNotificationEntity({
      id: 'notification-3',
      eventKey: 'comment.mention',
      type: 'action',
      status: 'unread',
      title: 'Title',
      body: 'Body',
      createdAt: '2026-03-02T00:00:00.000Z',
    });

    expect(result).toMatchObject({
      eventKey: 'comment.mention',
      type: 'action',
      status: 'unread',
    });
  });
});
