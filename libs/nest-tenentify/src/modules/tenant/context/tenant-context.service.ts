import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { TenantContextUnavailableError } from '../../../common/exceptions/tenentify.exceptions';
import { isUsableTenantId } from '../../../common/utils/actor.utils';

/** The shape held in async storage. A mutable box, so the guard can fill it in later. */
interface TenantStore {
  tenantId?: string | number;
}

/**
 * Per-request tenant scope backed by `AsyncLocalStorage`.
 *
 * The storage is static so that every injected instance — and any code holding
 * the class rather than an instance — observes the same scope.
 */
@Injectable()
export class TenantContext {
  private static readonly storage = new AsyncLocalStorage<TenantStore>();

  /**
   * Runs `callback` with `tenantId` in scope.
   *
   * Use this for work that is not driven by an HTTP request — queue consumers,
   * cron jobs, seed scripts — where no guard has established a scope.
   *
   * The scope ends when the callback's promise settles, so `await` the result.
   */
  run<T>(tenantId: string | number, callback: () => T): T {
    if (!isUsableTenantId(tenantId)) {
      throw new TypeError(
        '[nest-tenentify] TenantContext.run() requires a non-empty string or finite number tenantId, ' +
          `received: ${String(tenantId)}`,
      );
    }
    return TenantContext.storage.run({ tenantId }, callback);
  }

  /**
   * Runs `callback` inside a fresh, empty scope.
   *
   * `TenantContextMiddleware` uses this to give each request its own store
   * before authentication has determined the tenant.
   */
  runIsolated<T>(callback: () => T): T {
    return TenantContext.storage.run({}, callback);
  }

  /** Runs `callback` with no tenant in scope, e.g. for a deliberate cross-tenant admin query. */
  exit<T>(callback: () => T): T {
    return TenantContext.storage.exit(callback);
  }

  /**
   * Establishes `tenantId` for the remainder of the current async context.
   *
   * Writes into the surrounding store when one exists (the middleware case) and
   * otherwise falls back to `enterWith`, which is what makes the guard work
   * without the middleware mounted.
   *
   * A guard cannot use `run()` for this: `run()` restores the previous scope as
   * soon as its callback settles, which happens before Nest invokes the route
   * handler, leaving the handler and its services with no tenant at all.
   */
  setTenantId(tenantId: string | number): void {
    if (!isUsableTenantId(tenantId)) {
      throw new TypeError(
        '[nest-tenentify] TenantContext.setTenantId() requires a non-empty string or finite number tenantId, ' +
          `received: ${String(tenantId)}`,
      );
    }

    const store = TenantContext.storage.getStore();
    if (store) {
      store.tenantId = tenantId;
      return;
    }
    TenantContext.storage.enterWith({ tenantId });
  }

  /** The tenant in scope, or `undefined` outside any scope. */
  getTenantId(): string | number | undefined {
    return TenantContext.storage.getStore()?.tenantId;
  }

  /** True when a tenant is in scope. */
  hasTenant(): boolean {
    return this.getTenantId() !== undefined;
  }

  /**
   * The tenant in scope, or throws.
   *
   * Prefer this in repositories: it turns "I forgot to scope this query" into a
   * crash instead of a silent read across every tenant's rows.
   */
  getTenantIdOrThrow(): string | number {
    const tenantId = this.getTenantId();
    if (tenantId === undefined) throw new TenantContextUnavailableError();
    return tenantId;
  }
}
