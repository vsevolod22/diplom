import {
  buildRecordingErrorDialogProps,
  buildSaveRecordingModalProps,
  buildScreenRecorderModel,
  buildStartRecordingModalProps,
} from '@/pages/dashboard/model/modules/recording-flow-dialogs';

describe('recording-flow-dialogs helpers', () => {
  it('builds screen recorder model and wraps onReady setter correctly', () => {
    let capturedStartFn: ((options?: { meetingId?: string }) => Promise<void>) | null = null;
    const startFn = jest.fn(async () => undefined);

    const model = buildScreenRecorderModel({
      isRecordingModalOpen: true,
      isRecording: false,
      meetingId: 'meeting-1',
      onStop: jest.fn(),
      onError: jest.fn(),
      onReady: ((value) => {
        capturedStartFn = typeof value === 'function' ? value(null) : value;
      }) as never,
      enableMicrophone: true,
    });

    model.props.onReady(startFn);

    expect(model.shouldRender).toBe(true);
    expect(model.props.meetingId).toBe('meeting-1');
    expect(model.props.enableMicrophone).toBe(true);
    expect(capturedStartFn).toBe(startFn);
  });

  it('builds start/save modal props without transformations', () => {
    const startProps = buildStartRecordingModalProps({
      isOpen: true,
      setIsOpen: jest.fn() as never,
      onStartRecording: jest.fn(async () => undefined),
      projectOptions: [{ id: 'project-1', title: 'Project' }],
      projectsLoading: false,
      defaultProjectId: 'project-1',
    });

    const saveProps = buildSaveRecordingModalProps({
      isOpen: true,
      onOpenChange: jest.fn(),
      onSave: jest.fn(),
      onDiscard: jest.fn(),
    });

    expect(startProps.open).toBe(true);
    expect(startProps.defaultProjectId).toBe('project-1');
    expect(startProps.projects).toHaveLength(1);
    expect(saveProps.open).toBe(true);
    expect(typeof saveProps.onOpenChange).toBe('function');
    expect(typeof saveProps.onSave).toBe('function');
    expect(typeof saveProps.onDiscard).toBe('function');
  });

  it('builds error dialog props with shared confirm/cancel handler', () => {
    const onConfirm = jest.fn();
    const props = buildRecordingErrorDialogProps({
      error: 'Boom',
      onConfirm,
      confirmLabel: 'OK',
    });

    expect(props.open).toBe(true);
    expect(props.title).toBe('Boom');
    expect(props.confirmLabel).toBe('OK');
    expect(props.showCancelButton).toBe(false);

    props.onConfirm();
    props.onCancel();

    expect(onConfirm).toHaveBeenCalledTimes(2);
  });
});
