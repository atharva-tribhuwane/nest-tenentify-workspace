import { ForbiddenException, UnauthorizedException } from '@nestjs/common';

/**
 * Thrown at bootstrap when the module is handed options it cannot work with.
 *
 * Failing during startup is deliberate: a misconfigured auth module that boots
 * is far more dangerous than an application that refuses to start.
 */
export class TenentifyConfigurationError extends Error {
  constructor(message: string) {
    super(`[nest-tenentify] ${message}`);
    this.name = 'TenentifyConfigurationError';
  }
}

/**
 * Thrown when a strategy resolves to something that is not a usable actor
 * (for example an object with no `tenantId`).
 *
 * Surfaces as a 401 so the client learns nothing about the internal failure,
 * while the guard logs the precise reason for the operator.
 */
export class InvalidActorError extends UnauthorizedException {
  readonly reasons: readonly string[];

  constructor(strategyName: string, reasons: string[]) {
    super('Unauthorized');
    this.name = 'InvalidActorError';
    this.reasons = Object.freeze([...reasons]);
    this.strategyName = strategyName;
  }

  readonly strategyName: string;
}

/**
 * Thrown by `@CurrentActor()` when no actor is attached to the request.
 *
 * In practice this means `TenentifyGuard` never ran for the route — either it
 * was not applied, or the route is `@AllowAnonymous()`. Both are bugs at the
 * call site, so this fails closed rather than handing the handler `undefined`.
 */
export class ActorNotFoundError extends UnauthorizedException {
  constructor() {
    super('Unauthorized');
    this.name = 'ActorNotFoundError';
  }
}

/** Thrown when a declared authorization requirement is not satisfied. */
export class AuthorizationDeniedError extends ForbiddenException {
  constructor(message: string) {
    super(message);
    this.name = 'AuthorizationDeniedError';
  }
}

/**
 * Thrown when `getTenantIdOrThrow()` is called with no tenant established.
 *
 * Deliberately not an `HttpException`: reaching this point means a repository
 * or service tried to scope a query with no tenant in scope, which must crash
 * loudly instead of quietly running unscoped.
 */
export class TenantContextUnavailableError extends Error {
  constructor() {
    super(
      '[nest-tenentify] Operation attempted outside of a valid tenant context. ' +
        'Ensure TenentifyGuard ran for this request, or wrap the call in TenantContext.run().',
    );
    this.name = 'TenantContextUnavailableError';
  }
}
