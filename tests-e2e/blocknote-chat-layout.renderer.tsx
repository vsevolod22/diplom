import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUp, Minus, RefreshCw, Sparkles } from 'lucide-react';
import { ChatBubble } from '@/features/report-chat/ui/ChatConversation/ChatConversation';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { ChatMarkdownComposer } from '@/features/report-chat/ui/ChatMarkdownComposer/ChatMarkdownComposer';
import { scanChatInputFeedback } from '@/features/report-chat/model/scanChatInputFeedback';
import { validChatText } from '@/shared/api/scans/llmChatContract';
import '@/app/styles/index.css';
import '@/features/scans/scan-a1.css';
import '@/pages/scans/scan-detail-a1.css';
import '@/features/report-chat/ui/ScanChatWidget/scan-chat-widget.css';

// This fixture never sends a question: submission is captured in memory only.
function ControlledComposer() {
  const [value, setValue] = useState('');
  const [disabled, setDisabled] = useState(false);
  const [submitted, setSubmitted] = useState<string[]>([]);
  const textareaRef = useRef<HTMLElement>(null);
  const feedback = scanChatInputFeedback(value);

  return (
    <main className="scan-a1" style={{ width: '100%', maxWidth: 600, padding: 12 }}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted((previous) => [...previous, value]);
        }}
      >
        <ChatMarkdownComposer
          value={value}
          onChange={setValue}
          textareaRef={textareaRef}
          disabled={disabled}
          invalid={Boolean(feedback)}
          describedBy="fixture-feedback"
        />
        <p id="fixture-feedback">{feedback ?? 'Допустимый вопрос'}</p>
        <button type="submit" disabled={disabled || !validChatText(value)}>
          Отправить тестовый вопрос
        </button>
      </form>
      <button onClick={() => setValue('## Повторная проверка\n\n**Сохранённый** вопрос\n\n- Первый пункт')}>
        Внешний повтор
      </button>
      <button onClick={() => setValue('')}>Внешний сброс</button>
      <button onClick={() => setValue('Alpha paragraph\n\nBeta paragraph\n\nGamma paragraph')}>
        Три абзаца
      </button>
      <button onClick={() => setValue('# Existing H1')}>Исходный H1</button>
      <button onClick={() => setValue('## Existing H2\n\n## Second H2')}>Исходные H2</button>
      <button onClick={() => setValue('Before selected after')}>Подстрока</button>
      <button
        onClick={() => {
          setValue('## Retry heading\n\nRetry paragraph');
          textareaRef.current?.focus();
        }}
      >
        Повтор с фокусом как в панели
      </button>
      <button onClick={() => setDisabled((previous) => !previous)}>Переключить блокировку</button>
      <button onClick={() => setValue('я '.repeat(682) + 'я')}>Граница UTF-8</button>
      <button onClick={() => setValue('я '.repeat(683))}>Сверх лимита UTF-8</button>
      <pre data-testid="draft">{value}</pre>
      <output data-testid="bytes">{new TextEncoder().encode(value).length}</output>
      <output data-testid="submitted">{JSON.stringify(submitted)}</output>
    </main>
  );
}

// Deliberately synthetic: mirrors ScanChatWidget > body > ScanChatPanel's flex
// hierarchy with production CSS and the real editor, not the panel's data machine.
function LongTranscriptLayout() {
  const [value, setValue] = useState('Как проверить исправление в сохранённом отчёте?');
  const [submissions, setSubmissions] = useState(0);
  const [utilityClicks, setUtilityClicks] = useState(0);
  const textareaRef = useRef<HTMLElement>(null);

  return (
    <main className="scan-a1">
      <div
        className="scan-a1 scan-chat-widget"
        role="dialog"
        aria-modal="false"
        aria-labelledby="layout-title"
      >
        <header className="scan-chat-widget__header">
          <div className="scan-chat-widget__identity">
            <span className="scan-chat-widget__icon">
              <Sparkles size={19} aria-hidden="true" />
            </span>
            <div>
              <h2 id="layout-title">Ассистент отчёта</h2>
              <p>Находки, приоритеты и исправления</p>
            </div>
          </div>
          <button type="button" className="scan-chat-widget__minimize" aria-label="Свернуть чат">
            <Minus size={21} aria-hidden="true" />
          </button>
        </header>
        <div className="scan-chat-widget__body">
          <section
            className="scan-a1__chat"
            aria-label="Чат по отчёту"
            style={{ minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' }}
          >
            <div className="scan-chat-content">
              <div className="scan-chat-conversation" aria-label="Сохранённая переписка">
                {Array.from({ length: 24 }, (_, index) => (
                  <article key={index}>
                    <ChatBubble direction="outgoing">
                      <h5>Вопрос · ответ сохранён</h5>
                      <p>Синтетический вопрос {index + 1}: что проверить в образе?</p>
                    </ChatBubble>
                    <ChatBubble direction="incoming">
                      <h5>Ответ · проверьте по источникам</h5>
                      <p>
                        {'Сохранённая синтетическая история: проверьте пакет, исправленную версию и применимость обновления. '.repeat(
                          4,
                        )}
                      </p>
                      <details className="scan-chat-sources">
                        <summary>
                          Источники (1) <span>Сверить с отчётом</span>
                        </summary>
                        <p>Синтетический источник</p>
                      </details>
                    </ChatBubble>
                  </article>
                ))}
              </div>
            </div>
            <form
              className="scan-a1__compose"
              aria-label="Отправка вопроса по отчёту"
              onSubmit={(event) => {
                event.preventDefault();
                setSubmissions((previous) => previous + 1);
              }}
            >
              <div className="scan-chat-compose-field">
                <ChatMarkdownComposer
                  value={value}
                  onChange={setValue}
                  textareaRef={textareaRef}
                  describedBy="scan-chat-input-help"
                />
                <div className="scan-chat-compose-actions">
                  <button
                    className="scan-chat-send"
                    type="submit"
                    aria-label="Отправить вопрос"
                    disabled={!validChatText(value)}
                  >
                    <ArrowUp size={20} strokeWidth={2.5} aria-hidden="true" />
                    Отправить вопрос
                  </button>
                </div>
              </div>
              <p id="scan-chat-input-error" />
              <small id="scan-chat-input-help" className="scan-chat-sr-only">
                Markdown · без ссылок, HTML и секретов · до 2048 байт UTF-8.
              </small>
              <p id="scan-chat-connection" />
              <p id="scan-chat-send-help" className="scan-chat-paid-notice">
                ModuleAPI · платно · $5 на аккаунт за всё время. Оценка — не счёт.
                <br />
                Нажатием передаёте вопрос, историю и контекст отчёта. Хранение/обучение неизвестны.
              </p>
              <p className="scan-chat-quota-notice" />
            </form>
            <div className="scan-chat-utilities">
              <div className="scan-chat-info-action">
                <ScanInfoDialog
                  title="Данные и использование"
                  description="Синтетические условия, без отправки данных."
                >
                  <p>Только проверка компоновки.</p>
                </ScanInfoDialog>
              </div>
              <details className="scan-chat-technical scan-chat-decisions">
                <summary>Решения · 0</summary>
                <p>Синтетические решения</p>
              </details>
              <button
                type="button"
                className="scan-chat-refresh"
                aria-label="Обновить историю"
                onClick={() => setUtilityClicks((previous) => previous + 1)}
              >
                <RefreshCw size={16} aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </div>
      <output data-testid="layout-submissions" hidden>
        {submissions}
      </output>
      <output data-testid="layout-utility-clicks" hidden>
        {utilityClicks}
      </output>
    </main>
  );
}

if (new URLSearchParams(location.search).has('long-transcript')) {
  createRoot(document.getElementById('root')!).render(<LongTranscriptLayout />);
} else if (new URLSearchParams(location.search).has('composer')) {
  createRoot(document.getElementById('root')!).render(<ControlledComposer />);
} else {
  // Reuse only the existing in-memory data fixture; no existing test is modified.
  void import('./chat-widget-layout.renderer');
}
