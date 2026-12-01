import { describe, expect, it } from 'vitest';
import {
  buildAdminSupportOfficePreviewUrl,
  formatAdminSupportAttachmentTypeLabel,
  getAdminSupportAttachmentExtension,
  resolveAdminSupportAttachmentPreview,
} from '../../src/admin-app/features/support/model/utils/attachment-preview';
import { decodeAdminSupportAttachmentText } from '../../src/admin-app/features/support/model/utils/attachment-text-decoder';

describe('admin support attachment preview', () => {
  it('detects Microsoft Office files by extension and builds Office viewer URL', () => {
    const fileUrl = 'https://storage.example.com/support/report.docx?X-Amz-Signature=test';
    const preview = resolveAdminSupportAttachmentPreview({
      contentType: null,
      fileName: 'report.docx',
      fileUrl,
    });

    expect(preview.action).toBe('dialog');
    expect(preview.kind).toBe('office');
    expect(preview.previewUrl).toBe(buildAdminSupportOfficePreviewUrl(fileUrl));
    expect(preview.previewUrl).toContain(encodeURIComponent(fileUrl));
  });

  it('detects PowerPoint files by MIME type', () => {
    const preview = resolveAdminSupportAttachmentPreview({
      contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      fileName: 'presentation',
      fileUrl: 'https://storage.example.com/support/presentation',
    });

    expect(preview.action).toBe('dialog');
    expect(preview.kind).toBe('office');
  });

  it('uses direct dialog preview for PDF files', () => {
    const fileUrl = 'https://storage.example.com/support/manual.pdf';
    const preview = resolveAdminSupportAttachmentPreview({
      contentType: 'application/pdf; charset=binary',
      fileName: 'manual',
      fileUrl,
    });

    expect(preview.action).toBe('dialog');
    expect(preview.kind).toBe('pdf');
    expect(preview.previewUrl).toBe(fileUrl);
  });

  it('opens video files in the preview dialog', () => {
    const fileUrl = 'https://storage.example.com/support/demo.mp4';
    const preview = resolveAdminSupportAttachmentPreview({
      contentType: null,
      fileName: 'demo.mp4',
      fileUrl,
    });

    expect(preview.action).toBe('dialog');
    expect(preview.kind).toBe('video');
    expect(preview.previewUrl).toBe(fileUrl);
    expect(preview.sourceType).toBe('video/mp4');
  });

  it('detects markdown files as markdown preview', () => {
    const fileUrl = 'https://storage.example.com/support/protocol.md';
    const preview = resolveAdminSupportAttachmentPreview({
      contentType: null,
      fileName: 'protocol.md',
      fileUrl,
    });

    expect(preview.action).toBe('dialog');
    expect(preview.kind).toBe('markdown');
    expect(preview.previewUrl).toBe(fileUrl);
  });

  it('decodes markdown preview content as UTF-8 by default', () => {
    const content = '# 🎬 WebSocket AV Recording Protocol\n\n## Общая модель';
    const encodedContent = new TextEncoder().encode(content);
    const buffer = encodedContent.buffer.slice(
      encodedContent.byteOffset,
      encodedContent.byteOffset + encodedContent.byteLength,
    );

    expect(decodeAdminSupportAttachmentText(buffer, 'text/markdown')).toBe(content);
    expect(decodeAdminSupportAttachmentText(buffer, 'text/markdown; charset=windows-1251')).toBe(content);
  });

  it('keeps audio files as direct links', () => {
    const fileUrl = 'https://storage.example.com/support/voice.mp3';
    const preview = resolveAdminSupportAttachmentPreview({
      contentType: null,
      fileName: 'voice.mp3',
      fileUrl,
    });

    expect(preview.action).toBe('new-tab');
    expect(preview.kind).toBe('media');
    expect(preview.previewUrl).toBe(fileUrl);
  });

  it('formats file type fallback from file extension', () => {
    expect(
      getAdminSupportAttachmentExtension(
        'Документ без расширения',
        'https://storage.example.com/support/%D0%A1%D0%BC%D0%B5%D1%82%D0%B0.xlsx?token=1',
      ),
    ).toBe('xlsx');
    expect(
      formatAdminSupportAttachmentTypeLabel({
        contentType: '',
        fileName: 'budget.xlsx',
        fileUrl: 'https://storage.example.com/support/budget',
      }),
    ).toBe('XLSX');
  });
});
