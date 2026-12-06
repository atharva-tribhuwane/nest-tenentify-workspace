import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Inject,
  Injectable,
  Logger,
  Type,
  UnauthorizedException,
} from '@nestjs/common';
import { ContextIdFactory, ModuleRef, Reflector } from '@nestjs/core';
import { STRATEGY_REGISTRY } from '../../../constants/injection-tokens.constants';
import {
  CHECK_POLICIES_KEY,
  PERMISSIONS_KEY,
  ROLES_KEY,
} from '../../../constants/metadata.constants';
import {
  AuthorizationDeniedError,
  InvalidActorError,
  TenentifyConfigurationError,
} from '../../../common/exceptions/tenentify.exceptions';
import { validateActor } from '../../../common/utils/actor.utils';
import {
  findIgnoredRequirements,
  ignoredRequirementsMessage,
  isAnonymousRoute,
} from '../../../common/utils/anonymous.utils';
import { isPolicyHandlerClass } from '../../../common/utils/policy.utils';
import {
  AnyAuthenticatedActor,
  IAuthStrategy,
} from '../../../interfaces/auth.interface';
import { IPolicyHandler, Policy } from '../../../interfaces/policy.interface';
import { TenantContext } from '../../tenant/context/tenant-context.service';

type TenentifyRequest = Record<string, unknown> & {
  actor?: AnyAuthenticatedActor;
};

/**
 * Runs the authentication and authorization pipeline for a request:
 *
 * 1. anonymous check — `@AllowAnonymous()` short-circuits everything
 * 2. authentication — the first strategy to return an actor wins
 * 3. validation — the actor is checked and frozen
 * 4. tenant scope — established for the handler and everything downstream
 * 5. roles, then permissions, then policies
 *
 * Every check denies unless it explicitly succeeds.
 */
@Injectable()
export class TenentifyGuard implements CanActivate {
  private readonly logger = new Logger(TenentifyGuard.name);

  // Unregistered policy classes, built once and reused like singletons.
  private readonly createdPolicies = new Map<
    Type<IPolicyHandler>,
    IPolicyHandler
  >();

  constructor(
    private readonly reflector: Reflector,
    private readonly tenantContext: TenantContext,
    private readonly moduleRef: ModuleRef,
    @Inject(STRATEGY_REGISTRY) private readonly strategies: IAuthStrategy[],
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.isAnonymousAllowed(context)) return true;

    const request = context.switchToHttp().getRequest<TenentifyRequest>();

    const actor = await this.authenticateRequest(request);
    if (!actor) throw new UnauthorizedException();

    request.actor = actor;

    // Established with `setTenantId` rather than wrapped in `run()` so the scope
    // survives past this guard into the interceptors, handler and services. A
    // `run()` callback's scope ends when it settles, which is before the handler
    // is ever invoked.
    this.tenantContext.setTenantId(actor.tenantId);

    this.verifyRoles(context, actor);
    this.verifyPermissions(context, actor);
    await this.verifyPolicies(context, actor);

    return true;
  }

  /**
   * True for an `@AllowAnonymous()` route. Throws when that route also declares
   * requirements, since skipping them silently would fail open.
   */
  private isAnonymousAllowed(context: ExecutionContext): boolean {
    const handler = context.getHandler();
    const controller = context.getClass();
    if (!isAnonymousRoute(this.reflector, handler, controller)) return false;

    const ignored = findIgnoredRequirements(
      this.reflector,
      handler,
      controller,
    );
    if (ignored.length > 0) {
      throw new TenentifyConfigurationError(
        ignoredRequirementsMessage(controller, handler.name, ignored),
      );
    }
    return true;
  }

  /**
   * Collects the requirement declared at each level, method first.
   *
   * Uses `getAll` rather than `getAllAndOverride`, because overriding lets a
   * method silently discard the requirement its controller declared, and
   * rather than `getAllAndMerge`, because flattening OR-semantics role lists
   * into one array *weakens* them: a controller requiring `ADMIN` merged with a
   * method requiring `EDITOR` would admit an actor holding only `EDITOR`.
   *
   * Each level is returned separately so each can be enforced on its own.
   */
  private requirementsFor<T>(context: ExecutionContext, key: string): T[][] {
    const levels = this.reflector.getAll<(T[] | undefined)[]>(key, [
      context.getHandler(),
      context.getClass(),
    ]);
    return (levels ?? []).filter((level): level is T[] => Array.isArray(level));
  }

  private async authenticateRequest(
    request: TenentifyRequest,
  ): Promise<AnyAuthenticatedActor | null> {
    for (const strategy of this.strategies) {
      const name = strategy?.name ?? 'unnamed';

      let candidate: unknown;
      try {
        candidate = await strategy.authenticate(request);
      } catch (error) {
        // A 401 means "this request is not mine" — let the next strategy try.
        // Any other HttpException is a deliberate decision (locked, throttled,
        // forbidden) and must reach the client instead of being flattened.
        if (error instanceof HttpException && error.getStatus() !== 401)
          throw error;
        if (!(error instanceof HttpException)) {
          // Never swallow silently: an unavailable key server looks exactly
          // like a bad credential to the client, and only the log tells them apart.
          this.logger.error(
            `Strategy "${name}" threw an unexpected error; continuing to the next strategy.`,
            error instanceof Error ? error.stack : String(error),
          );
        }
        continue;
      }

      if (candidate === null || candidate === undefined) continue;

      const result = validateActor(candidate);
      if (!result.ok) {
        // Fail closed. An actor with no tenantId would otherwise be authorized
        // with an undefined tenant scope, which is a cross-tenant read waiting
        // to happen.
        this.logger.error(
          `Strategy "${name}" returned an invalid actor and was rejected: ${result.reasons.join('; ')}`,
        );
        throw new InvalidActorError(name, result.reasons);
      }

      return result.actor;
    }

    return null;
  }

  private verifyRoles(
    context: ExecutionContext,
    actor: AnyAuthenticatedActor,
  ): void {
    const held = actor.roles ?? [];

    for (const required of this.requirementsFor<unknown>(context, ROLES_KEY)) {
      if (required.length === 0) {
        throw new AuthorizationDeniedError(
          'Access Denied: Empty Role Requirement',
        );
      }
      if (!required.some((role) => held.includes(role))) {
        throw new AuthorizationDeniedError(
          'Access Denied: Insufficient Role Level',
        );
      }
    }
  }

  private verifyPermissions(
    context: ExecutionContext,
    actor: AnyAuthenticatedActor,
  ): void {
    const held = actor.permissions ?? [];

    for (const required of this.requirementsFor<unknown>(
      context,
      PERMISSIONS_KEY,
    )) {
      if (required.length === 0) {
        throw new AuthorizationDeniedError(
          'Access Denied: Empty Permission Requirement',
        );
      }
      if (!required.every((permission) => held.includes(permission))) {
        throw new AuthorizationDeniedError(
          'Access Denied: Missing Required Permissions',
        );
      }
    }
  }

  private async verifyPolicies(
    context: ExecutionContext,
    actor: AnyAuthenticatedActor,
  ): Promise<void> {
    const levels = this.requirementsFor<Policy>(context, CHECK_POLICIES_KEY);

    for (const policies of levels) {
      for (const policy of policies) {
        const outcome = isPolicyHandlerClass(policy)
          ? await this.runClassPolicy(policy, actor, context)
          : await policy(actor, context);

        // Strict comparison. A policy that returns a truthy non-boolean — a
        // string, an object, an unawaited thenable — is a bug, and treating it
        // as consent is how such a bug becomes an authorization bypass.
        if (outcome !== true) {
          throw new AuthorizationDeniedError(
            'Access Denied: Policy Requirement Not Met',
          );
        }
      }
    }
  }

  private async runClassPolicy(
    policy: Type<IPolicyHandler>,
    actor: AnyAuthenticatedActor,
    context: ExecutionContext,
  ): Promise<unknown> {
    const handler = await this.resolvePolicyHandler(policy, context);

    if (typeof handler.handle !== 'function') {
      throw new TenentifyConfigurationError(
        `Policy "${policy.name}" does not implement handle(actor, context).`,
      );
    }

    // Outside the resolution try/catch on purpose: an error thrown by the
    // policy's own logic must propagate, not be mistaken for a DI failure and
    // retried against a freshly constructed instance.
    return handler.handle(actor, context);
  }

  /**
   * Resolves a policy class as a singleton provider, a request-scoped provider,
   * or, when it was never registered, an instance built once and reused.
   */
  private async resolvePolicyHandler(
    policy: Type<IPolicyHandler>,
    context: ExecutionContext,
  ): Promise<IPolicyHandler> {
    // Already known to be unregistered: skip the DI lookups that would throw.
    const cached = this.createdPolicies.get(policy);
    if (cached) return cached;

    try {
      return this.moduleRef.get(policy, { strict: false });
    } catch {
      /* not a singleton provider — try the request scope */
    }

    // Tie the scoped instance to this request so `@Inject(REQUEST)` works.
    const request = context.switchToHttp().getRequest<object>();
    const contextId = ContextIdFactory.getByRequest(request);
    this.moduleRef.registerRequestByContextId(request, contextId);
    try {
      return await this.moduleRef.resolve(policy, contextId, { strict: false });
    } catch {
      /* not registered at all — build it once */
    }

    try {
      const created = await this.moduleRef.create(policy);
      this.createdPolicies.set(policy, created);
      this.logger.warn(
        `Policy "${policy.name}" is not registered in any module's providers; ` +
          'created one instance for reuse. Register it to silence this warning.',
      );
      return created;
    } catch (error) {
      throw new TenentifyConfigurationError(
        `Policy "${policy.name}" could not be resolved or instantiated. Register it ` +
          "in your module's providers, or give it a no-argument constructor. " +
          `Cause: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
