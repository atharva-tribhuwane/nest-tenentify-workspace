/**
 * DI tokens used by the library.
 *
 * These are plain strings rather than symbols so that consumers can reference
 * them from a different copy of the package without identity mismatches.
 */

/** Resolves to `IAuthStrategy[]` — every strategy passed to `register()`. */
export const STRATEGY_REGISTRY = 'TENENTIFY_STRATEGY_REGISTRY';

/** Resolves to the frozen `TenentifyModuleOptions` the module was built with. */
export const AUTH_OPTIONS = 'TENENTIFY_AUTH_OPTIONS';
