import { DynamicModule, Global, Module, Provider, Type } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR, DiscoveryModule } from '@nestjs/core';
import {
  AUTH_OPTIONS,
  STRATEGY_REGISTRY,
} from './constants/injection-tokens.constants';
import { TenentifyConfigurationError } from './common/exceptions/tenentify.exceptions';
import { IAuthStrategy } from './interfaces/auth.interface';
import { TenentifyModuleOptions } from './interfaces/tenentify-module-options.interface';
import { TenentifyGuard } from './modules/auth/guards/tenentify.guard';
import { AnonymousRouteValidator } from './modules/auth/validators/anonymous-route.validator';
import { TenantContext } from './modules/tenant/context/tenant-context.service';
import { TenantContextInterceptor } from './modules/tenant/interceptors/tenant-context.interceptor';
import { TenantContextMiddleware } from './modules/tenant/middleware/tenant-context.middleware';

/**
 * Rejects unusable options during startup.
 *
 * Nothing here is recoverable at request time: a module with no strategies
 * answers `401` for every guarded route, which is indistinguishable from a
 * credential problem and costs hours to diagnose.
 */
function assertValidOptions(options: TenentifyModuleOptions): void {
  if (options === null || typeof options !== 'object') {
    throw new TenentifyConfigurationError(
      'NestTenentifyModule.register() requires an options object.',
    );
  }

  const { strategies } = options;

  if (!Array.isArray(strategies)) {
    throw new TenentifyConfigurationError(
      '`strategies` must be an array of strategy classes.',
    );
  }

  if (strategies.length === 0) {
    throw new TenentifyConfigurationError(
      '`strategies` must contain at least one strategy class; otherwise every ' +
        'guarded route would reject every request.',
    );
  }

  const notConstructors = strategies.filter(
    (strategy) => typeof strategy !== 'function',
  );
  if (notConstructors.length > 0) {
    throw new TenentifyConfigurationError(
      '`strategies` must contain classes, not instances or plain values. ' +
        `Received: ${notConstructors.map((value) => typeof value).join(', ')}.`,
    );
  }

  const duplicates = strategies.filter(
    (strategy, index) => strategies.indexOf(strategy) !== index,
  );
  if (duplicates.length > 0) {
    throw new TenentifyConfigurationError(
      'Duplicate strategy classes in `strategies`: ' +
        `${[...new Set(duplicates.map((strategy) => strategy.name))].join(', ')}.`,
    );
  }
}

@Global()
@Module({})
export class NestTenentifyModule {
  /** The plug-and-play entry point. */
  static register(options: TenentifyModuleOptions): DynamicModule {
    assertValidOptions(options);

    const strategies: Type<IAuthStrategy>[] = [...options.strategies];
    const frozenOptions: TenentifyModuleOptions = Object.freeze({
      ...options,
      strategies,
      isGlobalGuard: options.isGlobalGuard === true,
      autoBindInterceptor: options.autoBindInterceptor !== false,
    });

    const providers: Provider[] = [
      ...strategies,
      TenantContext,
      TenantContextMiddleware,
      TenantContextInterceptor,
      AnonymousRouteValidator,

      // Always registered under its own token, even when bound globally. Binding
      // only via `{ provide: APP_GUARD, useClass: TenentifyGuard }` left the
      // `TenentifyGuard` token itself unprovided while the module still exported
      // it, so Nest threw `UnknownExportException` and the application could not
      // boot with `isGlobalGuard: true` at all.
      TenentifyGuard,

      {
        provide: STRATEGY_REGISTRY,
        // Collects every strategy instance into one array for the guard.
        useFactory: (...instances: IAuthStrategy[]) => instances,
        inject: strategies,
      },
      {
        provide: AUTH_OPTIONS,
        useValue: frozenOptions,
      },
    ];

    if (frozenOptions.autoBindInterceptor) {
      // Bound globally and unconditionally, because it is a no-op on any request
      // that has no actor. Interceptors run after guards, so this is the only
      // enhancer position from which the guard's tenant scope can be extended
      // over the handler.
      providers.push({
        provide: APP_INTERCEPTOR,
        useExisting: TenantContextInterceptor,
      });
    }

    if (frozenOptions.isGlobalGuard) {
      // `useExisting`, not `useClass`: one guard instance serves both the global
      // binding and any explicit `@UseGuards(TenentifyGuard)`.
      providers.push({ provide: APP_GUARD, useExisting: TenentifyGuard });
    }

    return {
      module: NestTenentifyModule,
      // DiscoveryModule lets AnonymousRouteValidator scan controllers at startup.
      imports: [DiscoveryModule],
      providers,
      exports: [
        TenantContext,
        TenantContextMiddleware,
        TenantContextInterceptor,
        TenentifyGuard,
        STRATEGY_REGISTRY,
        AUTH_OPTIONS,
      ],
    };
  }
}
