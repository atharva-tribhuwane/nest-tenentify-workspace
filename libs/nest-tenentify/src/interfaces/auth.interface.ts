/**
 * The core identity model.
 *
 * Generic so that consumers can substitute their own enums or unions and keep
 * IDE autocompletion on `@RequireRoles()` and `@RequirePermissions()`.
 */
export interface AuthenticatedActor<
  TRole = string,
  TPermission = string,
  TTenantId extends string | number = string | number,
  TAttributes = Record<string, unknown>,
> {
  /** Unique identifier for the actor. Must be a non-empty string. */
  id: string;

  /** The kind of actor: `'user'`, `'service'`, and so on. Must be non-empty. */
  type: string;

  /**
   * The tenant this actor belongs to.
   *
   * Required. The guard rejects an actor without a usable tenant id rather than
   * letting a request through with an undefined tenant scope.
   */
  tenantId: TTenantId;

  /** Roles held by the actor. Checked with OR semantics by `@RequireRoles()`. */
  roles: readonly TRole[];

  /** Granular permissions. Checked with AND semantics by `@RequirePermissions()`. */
  permissions: readonly TPermission[];

  /** Free-form metadata for attribute-based (ABAC) policy decisions. */
  attributes: TAttributes;
}

/** Any actor shape, for positions that must stay assignable from a consumer's narrowed type. */
export type AnyAuthenticatedActor = AuthenticatedActor<
  any,
  any,
  string | number,
  any
>;

/**
 * Contract every authentication method (JWT, API key, session, mTLS) implements.
 */
export interface IAuthStrategy<
  T extends AnyAuthenticatedActor = AnyAuthenticatedActor,
> {
  /** Identifies the strategy in logs and errors, e.g. `'jwt'`. */
  readonly name: string;

  /**
   * Attempts to authenticate the request.
   *
   * Return an actor on success, or `null` when this strategy does not apply so
   * that the next registered strategy gets a turn.
   *
   * Throwing is also meaningful: a `401` is treated as "not me, try the next
   * strategy", while any other `HttpException` (`403`, `423 Locked`, `429`) is
   * treated as a deliberate decision and short-circuits the chain. Unexpected
   * errors are logged and the chain continues, ending in a `401`.
   */
  authenticate(request: unknown): Promise<T | null> | T | null;
}
