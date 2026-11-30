import { Injectable, NestMiddleware } from '@nestjs/common';
import { TenantContext } from '../context/tenant-context.service';

/**
 * Gives each request its own tenant store.
 *
 * Mounting this is the recommended setup. The guard works without it by calling
 * `AsyncLocalStorage.enterWith`, but `enterWith` mutates the *current* async
 * context, so the store's lifetime is whatever async context the guard happened
 * to run in. Establishing the store in middleware bounds it to exactly one
 * request.
 *
 * ```ts
 * export class AppModule implements NestModule {
 *   configure(consumer: MiddlewareConsumer) {
 *     consumer.apply(TenantContextMiddleware).forRoutes('*');
 *   }
 * }
 * ```
 */
@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  constructor(private readonly tenantContext: TenantContext) {}

  use(_req: unknown, _res: unknown, next: (error?: unknown) => void): void {
    this.tenantContext.runIsolated(() => {
      next();
    });
  }
}
