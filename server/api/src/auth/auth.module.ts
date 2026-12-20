import { Module, type DynamicModule } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthStore } from './auth.store.js';
import { AccountLlmUsageController } from './account-llm-usage.controller.js';
import { AccountLlmUsageService } from './account-llm-usage.service.js';
import { LlmQuotaRuntime } from '../llm/quota-runtime.js';

import {
  PASSWORD_RESET_DELIVERY,
  PasswordResetService,
  type PasswordResetDelivery,
} from './password-reset.service.js';

@Module({
  controllers: [AuthController, AccountLlmUsageController],
  providers: [AuthStore, PasswordResetService, AccountLlmUsageService, LlmQuotaRuntime],
  exports: [AuthStore, LlmQuotaRuntime],
})
export class AuthModule {
  // Opt-in server composition; importing plain AuthModule keeps recovery disabled.
  // Use one descriptor throughout the composition to avoid duplicate AuthStore instances.
  static withPasswordReset(delivery: PasswordResetDelivery): DynamicModule {
    return { module: AuthModule, providers: [{ provide: PASSWORD_RESET_DELIVERY, useValue: delivery }] };
  }
}
