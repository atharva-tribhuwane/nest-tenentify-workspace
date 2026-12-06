import { Type } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ALLOW_ANONYMOUS_KEY,
  CHECK_POLICIES_KEY,
  PERMISSIONS_KEY,
  ROLES_KEY,
} from '../../constants/metadata.constants';

/** A route handler or controller, as accepted by `Reflector`. */
type MetadataTarget = Parameters<Reflector['get']>[1];

const REQUIREMENT_KEYS = [
  [ROLES_KEY, '@RequireRoles()'],
  [PERMISSIONS_KEY, '@RequirePermissions()'],
  [CHECK_POLICIES_KEY, '@CheckPolicies()'],
] as const;

/** True when `@AllowAnonymous()` applies to the route, from the method or its controller. */
export function isAnonymousRoute(
  reflector: Reflector,
  handler: MetadataTarget,
  controller: Type<unknown>,
): boolean {
  return (
    reflector.getAllAndOverride<unknown>(ALLOW_ANONYMOUS_KEY, [
      handler,
      controller,
    ]) === true
  );
}

/**
 * Lists requirements that `@AllowAnonymous()` would silently skip.
 *
 * Anonymous routes skip every check, so a requirement declared on the method, or
 * on a controller that is itself anonymous, would never run. A method-level
 * `@AllowAnonymous()` inside a protected controller is a deliberate exemption
 * and is not reported.
 */
export function findIgnoredRequirements(
  reflector: Reflector,
  handler: MetadataTarget,
  controller: Type<unknown>,
): string[] {
  if (!isAnonymousRoute(reflector, handler, controller)) return [];

  const controllerIsAnonymous =
    reflector.get<unknown>(ALLOW_ANONYMOUS_KEY, controller) === true;
  const targets: MetadataTarget[] = controllerIsAnonymous
    ? [handler, controller]
    : [handler];

  return REQUIREMENT_KEYS.filter(([key]) =>
    targets.some((target) => reflector.get(key, target) !== undefined),
  ).map(([, decorator]) => decorator);
}

/** Error message naming the route and the requirements it would skip. */
export function ignoredRequirementsMessage(
  controller: Type<unknown>,
  handlerName: string,
  ignored: string[],
): string {
  return (
    `${controller.name}.${handlerName} is @AllowAnonymous() but also declares ` +
    `${ignored.join(', ')}. Anonymous routes skip every check, so these would ` +
    'never run. Remove @AllowAnonymous() or the requirements.'
  );
}
