import { Inject, Module } from '@nestjs/common';
import { AuthStore } from '../auth/auth.store.js';
import { ArchiveController } from '../archive/archive.controller.js';
import { ArchiveService } from '../archive/archive.service.js';
import { chatConsentSource } from '../llm/history.service.js';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AuthModule } from '../auth/auth.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { LedgerStore } from '../ledger/ledger-store.js';
import { SecurityModule } from '../security/security.module.js';
import { OciModule } from './oci.module.js';
import { OciResolver } from './oci-resolver.js';
import { inspectPublicImage } from './public-image-archive.js';
import { ScansController } from '../scans/scans.controller.js';
import { BrowserScansController } from '../scans/browser-scans.controller.js';
import { ScanHistoryController } from '../scans/scan-history.controller.js';
import { ScansService } from '../scans/scans.service.js';
import {
  PUBLIC_IMAGE_INSPECTOR,
  PublicImageScansService,
  type PublicImageInspector,
} from '../scans/public-image-scans.service.js';
import { localDbTrustAnchorFromEnv } from '../worker/vuln-db-trust.js';
import { BROWSER_SCAN_LOCAL_ORIGIN, BrowserIdentity } from '../llm/browser-identity.js';
import { LlmController } from '../llm/llm.controller.js';
import { LlmRuntime, LlmService } from '../llm/llm.service.js';
import { HistoryRuntime } from '../llm/history-runtime.js';
import { PUBLIC_LLM_REPORTS, ReportReader } from '../llm/report-context.js';
import { llmExceptionProvider } from '../llm/llm-exception.filter.js';
import {
  registerGitHubChatIngress,
  registerGitHubLunaIngress,
  registerHistoryIngress,
} from '../llm/history-ingress.js';
import { TranslationController } from '../llm/translation.controller.js';
import { registerTranslationIngress } from '../llm/translation-ingress.js';
import { GitHubScansController } from '../github/github-scans.controller.js';
import { GitHubLunaController } from '../github/github-luna.controller.js';
import { GitHubChatController } from '../github/github-chat.controller.js';

// Public image and pinned GitHub source profile. No default ScansModule/LlmModule imports:
// those would create another, restricted ScansService. Runtime/host are not exposed here.
@Module({
  imports: [AuthModule, LedgerModule, SecurityModule, OciModule],
  controllers: [
    ScansController,
    BrowserScansController,
    ArchiveController,
    ScanHistoryController,
    GitHubScansController,
    GitHubLunaController,
    GitHubChatController,
    LlmController,
    TranslationController,
  ],
  providers: [
    BrowserIdentity,
    ArchiveService,
    ReportReader,
    LlmRuntime,
    LlmService,
    llmExceptionProvider,
    { provide: HistoryRuntime, useFactory: () => new HistoryRuntime() },
    { provide: PUBLIC_LLM_REPORTS, useValue: true },
    { provide: BROWSER_SCAN_LOCAL_ORIGIN, useValue: 'http://127.0.0.1:8081' },
    { provide: PUBLIC_IMAGE_INSPECTOR, useValue: inspectPublicImage },
    {
      provide: ScansService,
      inject: [LedgerStore, OciResolver, PUBLIC_IMAGE_INSPECTOR],
      useFactory: (ledger: LedgerStore, resolver: OciResolver, inspect: PublicImageInspector) =>
        new PublicImageScansService(ledger, resolver, inspect, localDbTrustAnchorFromEnv()),
    },
  ],
})
export class PublicImageModule {
  constructor(@Inject(AuthStore) auth: AuthStore, @Inject(LlmRuntime) runtime: LlmRuntime) {
    auth.chatConsentSource = (version) => chatConsentSource(runtime.resolve(), version);
  }
}

// Reuse the existing bounded history intake; no runtime/host routes are imported.
export function configurePublicImageIngress(app: NestExpressApplication): void {
  registerHistoryIngress(app);
  registerGitHubLunaIngress(app);
  registerGitHubChatIngress(app);
  registerTranslationIngress(app);
  app.useBodyParser('json');
  app.useBodyParser('urlencoded', { extended: true });
}
