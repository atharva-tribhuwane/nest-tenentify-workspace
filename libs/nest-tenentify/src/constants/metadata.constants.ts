/**
 * Reflector metadata keys.
 *
 * Namespaced with a `tenentify:` prefix so they cannot collide with metadata
 * written by the application or by other libraries sharing the same handler.
 */

export const ROLES_KEY = 'tenentify:roles';
export const PERMISSIONS_KEY = 'tenentify:permissions';
export const CHECK_POLICIES_KEY = 'tenentify:policies';

/**
 * Marks a handler or controller as reachable without authentication.
 *
 * Read with a strict `=== true` comparison in the guard, so a stray truthy
 * value cannot accidentally open a route.
 */
export const ALLOW_ANONYMOUS_KEY = 'tenentify:allow-anonymous';
