import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const webrtcHookPath = path.resolve(repoRoot, 'src/features/meetings/media/model/hooks/use-web-rtc-recorder.ts');
const connectionModulePath = path.resolve(
  repoRoot,
  'src/features/meetings/media/model/modules/webrtc-recorder/connection.ts',
);
const videoStatsModulePath = path.resolve(
  repoRoot,
  'src/features/meetings/media/model/modules/webrtc-recorder/video-stats.ts',
);
const startModalPath = path.resolve(repoRoot, 'src/features/meetings/media/modules/StartRecordingModal/StartRecordingModal.tsx');
const startModalStateModulePath = path.resolve(
  repoRoot,
  'src/features/meetings/media/model/modules/start-recording-modal-state.ts',
);

describe('TASK-124 meetings recording internal decomposition', () => {
  it('useWebRTCRecorder delegates connection and stats helpers to model/modules', () => {
    const hookSource = fs.readFileSync(webrtcHookPath, 'utf8');

    expect(hookSource).toContain("from './model/webrtc-recorder/connection';");
    expect(hookSource).toContain("from './model/webrtc-recorder/video-stats';");

    expect(hookSource).not.toContain('const DEFAULT_ICE_SERVERS =');
    expect(hookSource).not.toContain('const getPreferredVideoCodecs =');
    expect(hookSource).not.toContain('const fmtAddr =');
  });

  it('StartRecordingModal delegates selection and validation logic to model helper', () => {
    const modalSource = fs.readFileSync(startModalPath, 'utf8');

    expect(modalSource).toContain("from './model/start-recording-modal-state';");
    expect(modalSource).toContain('resolveSelectedProjectId');
    expect(modalSource).toContain('buildRecordingProjectSelection');
    expect(modalSource).toContain('canStartRecording');

    expect(modalSource).not.toContain('projects.some((project) => project.id === defaultProjectId)');
  });

  it('new model/modules export reusable helpers for hook and modal decomposition', () => {
    const connectionSource = fs.readFileSync(connectionModulePath, 'utf8');
    const videoStatsSource = fs.readFileSync(videoStatsModulePath, 'utf8');
    const stateSource = fs.readFileSync(startModalStateModulePath, 'utf8');

    expect(connectionSource).toContain('export const buildIceConfiguration =');
    expect(connectionSource).toContain('export const sortVideoCodecsByPreference =');
    expect(videoStatsSource).toContain('export const selectPreferredIceCandidatePair =');
    expect(videoStatsSource).toContain('export const calculateVideoSenderRates =');
    expect(stateSource).toContain('export const resolveSelectedProjectId =');
    expect(stateSource).toContain('export const buildRecordingProjectSelection =');
    expect(stateSource).toContain('export const canStartRecording =');
  });
});
