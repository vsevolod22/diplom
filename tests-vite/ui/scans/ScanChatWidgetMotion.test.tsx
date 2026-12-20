import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRef, useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatWidget, type ScanChatWidgetControl } from '@/features/report-chat';

import { sourceTransport, status } from './llmChatFixtures';

const css = readFileSync(resolve('src/features/report-chat/ui/ScanChatWidget/scan-chat-widget.css'), 'utf8');
const lifecycle = vi.hoisted(() => ({ mounted: vi.fn(), unmounted: vi.fn() }));
// Widget ownership/retention only; the composer and ChatView are not under test here.
vi.mock('@/features/report-chat/ui/ScanChatPanel/ScanChatPanel', () => ({
  ScanChatPanel: function RetainedPanel() {
    const [draft, setDraft] = useState('');
    useEffect(() => {
      lifecycle.mounted();

      return () => {
        lifecycle.unmounted();
      };
    }, []);

    return (
      <textarea
        role="textbox"
        aria-label="Вопрос чату"
        contentEditable
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
    );
  },
}));

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function mount() {
  const controlRef = createRef<ScanChatWidgetControl>();
  const view = render(
    <>
      <button>Отчёт</button>
      <ScanChatWidget controlRef={controlRef} status={status} transport={sourceTransport()} />
    </>,
  );
  const launcher = screen.getByRole('button', { name: 'Открыть чат по отчёту' });
  const panel = document.getElementById(launcher.getAttribute('aria-controls')!)!;

  return { ...view, controlRef, launcher, panel, editor: screen.getByLabelText('Вопрос чату') };
}

it('retains the initially hidden/inert panel and opens with only one interactive launcher/window', () => {
  const { launcher, panel, editor } = mount();
  expect(panel).toHaveAttribute('hidden');
  expect(panel).toHaveAttribute('inert');
  expect(panel).toHaveAttribute('aria-hidden', 'true');
  expect(editor).toBeInTheDocument();
  expect(lifecycle.mounted).toHaveBeenCalledTimes(1);
  fireEvent.click(launcher);
  expect(panel).not.toHaveAttribute('hidden');
  expect(panel).not.toHaveAttribute('inert');
  expect(panel).toHaveAttribute('aria-hidden', 'false');
  expect(launcher).toHaveAttribute('hidden');
  expect(document.querySelectorAll('.scan-chat-launcher')).toHaveLength(1);
  expect(editor).toHaveFocus();
});

it('closes accessibility and interaction immediately, restoring focus without waiting for exit events', () => {
  const { launcher, panel, editor } = mount();
  fireEvent.click(launcher);
  fireEvent.change(editor, { target: { value: '**Retained** draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть чат' }));
  expect(panel).toHaveAttribute('inert');
  expect(panel).toHaveAttribute('aria-hidden', 'true');
  expect(panel).toHaveAttribute('hidden');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(launcher).toHaveFocus();
  expect(editor).toBeInTheDocument();
  fireEvent.transitionEnd(panel, { propertyName: 'display' });
  expect(launcher).toHaveFocus();
  fireEvent.click(launcher);
  expect(screen.getByRole('textbox', { name: 'Вопрос чату' })).toBe(editor);
  expect(editor).toHaveValue('**Retained** draft');
  expect(lifecycle.mounted).toHaveBeenCalledTimes(1);
  expect(lifecycle.unmounted).not.toHaveBeenCalled();
});

it('rapid Escape/reopen ignores obsolete animation events and schedules no focus timeout', () => {
  vi.useFakeTimers();
  const { launcher, panel, editor, controlRef } = mount();
  fireEvent.click(launcher);
  fireEvent.change(editor, { target: { value: 'Rapid-toggle draft' } });
  for (let cycle = 0; cycle < 20; cycle++) {
    fireEvent.keyDown(editor, { key: 'Escape' });
    expect(launcher).toHaveFocus();
    expect(panel).toHaveAttribute('inert');
    act(() => controlRef.current?.open());
    fireEvent.transitionEnd(panel, { propertyName: 'opacity' });
    fireEvent.transitionCancel(panel, { propertyName: 'transform' });
    fireEvent.animationEnd(panel);
    expect(editor).toHaveFocus();
    expect(panel).not.toHaveAttribute('inert');
    expect(launcher).toHaveAttribute('hidden');
  }
  const report = screen.getByRole('button', { name: 'Отчёт' });
  report.focus();
  act(() => vi.runAllTimers());
  fireEvent.transitionEnd(panel, { propertyName: 'display' });
  expect(report).toHaveFocus();
  expect(vi.getTimerCount()).toBe(0);
  expect(editor).toHaveValue('Rapid-toggle draft');
  expect(lifecycle.mounted).toHaveBeenCalledTimes(1);
  expect(lifecycle.unmounted).not.toHaveBeenCalled();
});

it('keeps the external open ref immediate while motion cannot steal later manual focus', () => {
  const { controlRef, panel, editor, launcher } = mount();
  act(() => controlRef.current?.open());
  expect(editor).toHaveFocus();
  const report = screen.getByRole('button', { name: 'Отчёт' });
  report.focus();
  fireEvent.transitionEnd(panel, { propertyName: 'opacity' });
  expect(report).toHaveFocus();
  expect(launcher).toHaveAttribute('hidden');
});

it('falls back to the launcher when the external opener is no longer available', () => {
  const { controlRef, editor, launcher } = mount();
  const report = screen.getByRole('button', { name: 'Отчёт' });
  act(() => controlRef.current?.open(report));
  expect(editor).toHaveFocus();
  report.hidden = true;
  fireEvent.keyDown(editor, { key: 'Escape' });
  expect(launcher).toHaveFocus();
});

it('preserves the mobile and short-window layouts', () => {
  expect(css).not.toContain('container-type');
  expect(css).toContain('max-height: calc(100% - 128px)');
  expect(css).toMatch(
    /@media \(max-width: 600px\)\s*\{[\s\S]*?\.scan-chat-widget\s*\{[^}]*top: max\(8px, env\(safe-area-inset-top\)\);[^}]*bottom: max\(8px, env\(safe-area-inset-bottom\)\);[^}]*height: auto;/,
  );
  expect(css).not.toMatch(/\.scan-chat-widget \.scan-chat-consent\s*\{[^}]*overflow-y:/);
  expect(css).toMatch(
    /@media \(max-height: 480px\)\s*\{[\s\S]*?\.scan-a1__compose\s*\{\s*max-height: calc\(100% - 96px\)/,
  );
  expect(css).toContain('@media (min-width: 601px) and (max-height: 700px)');
  expect(css).toMatch(
    /@media \(max-width: 600px\)\s*\{[\s\S]*?\.scan-a1-detail \.scan-chat-launcher\[data-draft\]:not\(\[hidden\]\)\s*\{\s*display: inline-flex;/,
  );
  expect(css).not.toContain('.scan-chat-launcher__draft');
  expect(css).toMatch(/\.scan-chat-launcher\s*\{[^}]*max-width: calc\(100vw - 32px\);/);
});

it('uses a discrete retained-display exit and starting style, with an immediate unsupported-browser fallback', () => {
  expect(css).toContain('@supports (transition-behavior: allow-discrete)');
  expect(css).toContain('@starting-style');
  expect(css).toContain('display 220ms allow-discrete');
  expect(css).toMatch(
    /\.scan-chat-widget\[hidden\]\s*\{[^}]*display: none !important;[^}]*pointer-events: none;/,
  );
  expect(css).toMatch(/\.scan-chat-launcher\[hidden\]\s*\{\s*display: none !important;\s*\}/);
});

it('disables both window and launcher animation for prefers-reduced-motion', () => {
  // JSDOM does not animate CSS; actual media/paint behavior is qualified in Chromium.
  expect(css).toMatch(
    /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.scan-chat-widget,\s*\.scan-chat-launcher\s*\{\s*transition: none;\s*animation: none;/,
  );
});
