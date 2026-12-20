import 'reflect-metadata';
import { Module, type Provider, type Type } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants.js';

// Isolated module metadata: no mutation of production DI or extra testing dependency.
export function overrideProvider(module: Type<unknown>, token: Type<unknown>, value: unknown): Type<unknown> {
  const providers = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, module) as Provider[];

  if (
    !providers.some(
      (provider) =>
        provider === token ||
        (typeof provider === 'object' && 'provide' in provider && provider.provide === token),
    )
  ) {
    throw new Error('Fixture provider must already exist in production module');
  }

  @Module({
    imports: Reflect.getMetadata(MODULE_METADATA.IMPORTS, module),
    controllers: Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module),
    exports: Reflect.getMetadata(MODULE_METADATA.EXPORTS, module),
    providers: providers.map((provider) =>
      provider === token ||
      (typeof provider === 'object' && 'provide' in provider && provider.provide === token)
        ? { provide: token, useValue: value }
        : provider,
    ),
  })
  class FixtureModule {}

  return FixtureModule;
}
