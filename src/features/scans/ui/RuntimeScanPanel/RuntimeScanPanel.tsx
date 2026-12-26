import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import {
  RuntimeTransport,
  type RuntimeCapabilities,
  type RuntimeReport,
  type RuntimeTarget,
} from '../../../../shared/api/scans/runtimeTransport';
import { scanSession } from '../../../../shared/api/auth/scanSession';
import { RuntimeCaptureForm } from './RuntimeCaptureForm/RuntimeCaptureForm';
import { RuntimeCaptureDetail } from './RuntimeCaptureDetail/RuntimeCaptureDetail';
import { RuntimeHistory } from './RuntimeHistory/RuntimeHistory';
import { useRuntimeActions, type CurrentAction } from './useRuntimeActions';
import { useRuntimeForm } from './useRuntimeForm';

function appendHistoryPage(previous: RuntimeReport[], page: RuntimeReport[]) {
  const previousIds = new Set(previous.map((report) => report.captureId));

  return [...previous, ...page.filter((report) => !previousIds.has(report.captureId))];
}

export function RuntimeScanPanel({ subject, generation }: { subject: string; generation: number }) {
  const sessionCurrent = useCallback(
    () => scanSession().subject === subject && scanSession().generation === generation,
    [subject, generation],
  );
  const transport = useMemo(() => new RuntimeTransport(subject, sessionCurrent), [subject, sessionCurrent]);
  const [caps, setCaps] = useState<RuntimeCapabilities | null>(null);
  const [targets, setTargets] = useState<RuntimeTarget[]>([]);
  const [history, setHistory] = useState<RuntimeReport[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [detail, setDetail] = useState<RuntimeReport | null>(null);
  const [imageId, setImageId] = useState('');
  const selectedCapture = useRef<string | null>(null);
  const { busy, error, setBusy, setError, fail, beginSession, endSession, invalidatePending, view, run } =
    useRuntimeActions(sessionCurrent);

  const form = useRuntimeForm({ targets, transport, run, refresh });
  const { clearConsent, clearInput, resetScope } = form;

  useEffect(() => {
    const abort = new AbortController();
    let active = true;
    beginSession();
    selectedCapture.current = null;
    clearConsent();
    setDetail(null);
    clearInput();
    setImageId('');
    resetScope();
    setBusy(false);
    setError('');
    setCaps(null);
    setTargets([]);
    setHistory([]);
    setCursor(null);
    Promise.all([
      transport.capabilities(abort.signal),
      transport.targets(abort.signal),
      transport.history(undefined, abort.signal),
    ])
      .then(([c, t, h]) => {
        if (active && sessionCurrent()) {
          setCaps(c);
          setTargets(t);
          setHistory(h.captures);
          setCursor(h.nextCursor);
        }
      })
      .catch((e) => {
        if (active && sessionCurrent()) {
          fail(e);
        }
      });

    return () => {
      active = false;
      endSession();
      abort.abort();
    };
  }, [
    transport,
    sessionCurrent,
    beginSession,
    endSession,
    fail,
    setBusy,
    setError,
    clearConsent,
    clearInput,
    resetScope,
  ]);

  const reset = () => {
    invalidatePending();
    selectedCapture.current = null;
    setBusy(false);
    setImageId('');
    clearConsent();
    clearInput();
    setDetail(null);
    setError('');
  };

  async function refresh(current: CurrentAction) {
    const id = selectedCapture.current;
    const selection = view.current;
    const [h, d] = await Promise.all([
      transport.history(),
      id ? transport.detail(id) : Promise.resolve(null),
    ]);

    if (!current() || view.current !== selection || selectedCapture.current !== id) {
      return;
    }

    setHistory(h.captures);
    setCursor(h.nextCursor);

    if (d) {
      setDetail(d);
    }
  }

  const selectCapture = (id: string) => {
    selectedCapture.current = id;
    view.current++;
    setDetail(null);
    setImageId('');

    return run(async (current) => {
      const d = await transport.detail(id);

      if (current()) {
        setDetail(d);
      }
    });
  };

  function loadMore(cursor: string) {
    return run(async (current) => {
      const h = await transport.history(cursor);

      if (!current()) {
        return;
      }

      setHistory((previous) => appendHistoryPage(previous, h.captures));
      setCursor(h.nextCursor);
    });
  }

  function submit() {
    return run(async (current) => {
      const request = form.submitRequest();

      if (!request) {
        return;
      }

      const receipt = await request;

      if (!current()) {
        return;
      }

      selectedCapture.current = receipt.captureId;
      const report = await transport.detail(receipt.captureId);

      if (!current()) {
        return;
      }

      setDetail(report);
      await refresh(current);
    });
  }

  function updateCapture(id: string, operation: 'cancel' | 'link') {
    return run(async (current) => {
      if (selectedCapture.current !== id || !current()) {
        return;
      }

      if (operation === 'cancel') {
        await transport.cancel(id);
      } else {
        await transport.imageLink(id, imageId);
      }

      if (!current()) {
        return;
      }

      if (operation === 'cancel') {
        await refresh(current);
      } else {
        const updated = await transport.detail(id);

        if (current()) {
          setDetail(updated);
        }
      }
    });
  }

  return (
    <section
      aria-labelledby="runtime-panel-title"
      className="my-6 min-w-0 space-y-4 rounded-xl border p-4 [overflow-wrap:anywhere]"
    >
      <h2 id="runtime-panel-title">Контейнер: отдельное runtime evidence</h2>
      <p>
        Исторический импорт не является live-сканированием. Host требует независимого opt-in; нативный macOS
        не равен Linux VM Docker Desktop.
      </p>
      <p>
        Не проверяются writable layer, содержимое volumes, traffic, effective isolation, exploitability и весь
        host.
      </p>
      {error ? <p role="alert">{error}</p> : null}
      <RuntimeCaptureForm
        subject={subject}
        busy={busy}
        liveCapture={Boolean(caps?.liveCapture)}
        fields={form.fields}
        onMode={(mode) => {
          reset();
          form.setMode(mode);
        }}
        onTarget={(id) => {
          reset();
          form.setTarget(id);
        }}
        onInput={form.changeInput}
        onConfirm={form.confirmScope}
        onRevoke={form.revokeConsent}
        onSubmit={submit}
      />
      <RuntimeHistory
        history={history}
        busy={busy}
        onRefresh={() => run(refresh)}
        onSelect={selectCapture}
        onNext={cursor ? () => loadMore(cursor) : null}
      />
      {detail ? (
        <RuntimeCaptureDetail
          detail={detail}
          busy={busy}
          imageId={imageId}
          onImageId={setImageId}
          onCancel={() => updateCapture(detail.captureId, 'cancel')}
          onLink={() => updateCapture(detail.captureId, 'link')}
        />
      ) : null}
    </section>
  );
}
