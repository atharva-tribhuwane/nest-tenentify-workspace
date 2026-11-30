import { ExecutionContext, Type } from '@nestjs/common';
import { AnyAuthenticatedActor } from './auth.interface';

/**
 * A DI-friendly policy. Prefer declaring `handle` as a prototype method
 * (`handle(...) {}`) rather than an instance field (`handle = () => {}`).
 */
export interface IPolicyHandler {
  /**
   * @param actor   the normalized, already-authenticated actor
   * @param context the Nest execution context, for request params, body, etc.
   * @returns `true` to allow. Anything else denies — the guard compares
   *          strictly against `true`, so a truthy non-boolean does not pass.
   */
  handle(
    actor: AnyAuthenticatedActor,
    context: ExecutionContext,
  ): boolean | Promise<boolean>;
}

/** A functional policy. Same strict `true` requirement as `IPolicyHandler.handle`. */
export type PolicyFunction = (
  actor: AnyAuthenticatedActor,
  context: ExecutionContext,
) => boolean | Promise<boolean>;

/** Either form is accepted by `@CheckPolicies()`. */
export type Policy = Type<IPolicyHandler> | PolicyFunction;
