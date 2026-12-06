import { Type } from '@nestjs/common';
import { IAuthStrategy } from './auth.interface';

export interface TenentifyModuleOptions {
  /**
   * Strategy classes to try, in order, e.g. `[JwtStrategy, ApiKeyStrategy]`.
   *
   * Must contain at least one entry. An empty list is rejected at bootstrap
   * because it would make every guarded route answer `401` with no indication
   * of why.
   */
  strategies: Type<IAuthStrategy>[];

  /**
   * Register `TenentifyGuard` as an application-wide guard.
   *
   * With this enabled, exempt your login and health routes explicitly using
   * `@AllowAnonymous()`.
   *
   * @default false
   */
  isGlobalGuard?: boolean;

  /**
   * Bind `TenantContextInterceptor` application-wide.
   *
   * Leave this on. It is what carries the tenant scope from the guard into your
   * route handlers and services; with it off, `TenantContext.getTenantId()`
   * returns `undefined` everywhere outside the guard unless you bind the
   * interceptor yourself.
   *
   * @default true
   */
  autoBindInterceptor?: boolean;
}
