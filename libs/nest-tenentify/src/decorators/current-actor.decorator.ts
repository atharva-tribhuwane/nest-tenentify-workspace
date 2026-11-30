import { ExecutionContext, createParamDecorator } from '@nestjs/common';
import { ActorNotFoundError } from '../common/exceptions/tenentify.exceptions';
import { AnyAuthenticatedActor } from '../interfaces/auth.interface';

/**
 * The extraction behind `@CurrentActor()`, exported so it can be unit tested
 * without going through Nest's parameter-metadata machinery.
 *
 * @internal
 */
export function extractCurrentActor(
  field: keyof AnyAuthenticatedActor | undefined,
  ctx: ExecutionContext,
): unknown {
  const request = ctx
    .switchToHttp()
    .getRequest<{ actor?: AnyAuthenticatedActor } | undefined>();

  const actor = request?.actor;

  // Throwing beats injecting `undefined`: downstream checks written with
  // optional chaining read `undefined` as "an actor with no roles and no
  // permissions" and carry on as though authorization had succeeded.
  if (!actor) throw new ActorNotFoundError();

  return field === undefined ? actor : actor[field];
}

/**
 * Injects the actor that `TenentifyGuard` authenticated for this request, or a
 * single field of it: `@CurrentActor('tenantId')`.
 *
 * Throws when no actor is attached, which means the guard did not run for the
 * route — either it was never applied, or the route is `@AllowAnonymous()`.
 */
export const CurrentActor = createParamDecorator(extractCurrentActor);
