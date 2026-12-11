import { MODULEAPI_MODEL, type ModuleApiDisclosure } from '@/shared/api/scans/llmPublicContract';

// Exercise the actual backend projection with an inert synthetic resolver. No runtime,
// credential/environment reader, provider, store or network is constructed or called.
const { moduleApiReadiness } = await import(
  /* @vite-ignore */ '../../../server/api/src/llm/' + 'public-readiness.ts'
);

type Options = {
  model?: ModuleApiDisclosure['model'];
  configured?: boolean;
  credential?: boolean;
  accounting?: boolean;
  quota?: boolean;
  history?: boolean;
};
export function moduleApiReadinessWire({
  model = MODULEAPI_MODEL,
  configured = true,
  credential = true,
  accounting = true,
  quota = true,
  history = true,
}: Options = {}) {
  return moduleApiReadiness(
    {
      inspect: () => ({
        configuration: configured ? { policy: { model } } : null,
        runtime: accounting ? {} : null,
      }),
      credentialReady: () => credential,
    },
    quota,
    history,
  );
}
