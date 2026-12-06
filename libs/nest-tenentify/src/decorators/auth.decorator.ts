import { CustomDecorator, SetMetadata } from '@nestjs/common';
import {
  ALLOW_ANONYMOUS_KEY,
  PERMISSIONS_KEY,
  ROLES_KEY,
} from '../constants/metadata.constants';
import { TenentifyConfigurationError } from '../common/exceptions/tenentify.exceptions';

function assertNonEmpty(kind: string, values: readonly unknown[]): void {
  if (values.length === 0) {
    throw new TenentifyConfigurationError(
      `@Require${kind}() was called with no arguments. An empty requirement would ` +
        'silently permit every actor, so it is rejected at startup. Remove the ' +
        'decorator if the route needs no check.',
    );
  }
}

/**
 * Requires that the actor hold **at least one** of `roles` (OR semantics).
 *
 * Applied to both a controller and one of its methods, each level is enforced
 * independently: the actor must satisfy the controller's list *and* the
 * method's list.
 */
export const RequireRoles = <T = string>(...roles: T[]): CustomDecorator => {
  assertNonEmpty('Roles', roles);
  return SetMetadata(ROLES_KEY, roles);
};

/**
 * Requires that the actor hold **every** entry in `permissions` (AND semantics).
 *
 * As with roles, controller-level and method-level lists are both enforced.
 */
export const RequirePermissions = <T = string>(
  ...permissions: T[]
): CustomDecorator => {
  assertNonEmpty('Permissions', permissions);
  return SetMetadata(PERMISSIONS_KEY, permissions);
};

/**
 * Exempts a handler or an entire controller from authentication.
 *
 * This is the escape hatch for login, signup and health endpoints when
 * `isGlobalGuard: true`. It skips authentication *and* authorization, so
 * `@CurrentActor()` will not work on an anonymous route.
 *
 * Applied to a controller it exempts every route in it, and a method cannot
 * opt back in. Startup fails if an anonymous route also declares roles,
 * permissions or policies, since those would never be checked.
 */
export const AllowAnonymous = (): CustomDecorator =>
  SetMetadata(ALLOW_ANONYMOUS_KEY, true);
