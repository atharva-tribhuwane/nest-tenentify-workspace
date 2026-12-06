import { AuthenticatedActor } from '../../interfaces/auth.interface';

/** A tenant identifier is only usable if it is a non-blank string or a finite number. */
export function isUsableTenantId(value: unknown): value is string | number {
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return Number.isFinite(value);
  return false;
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates and normalizes whatever a strategy returned.
 *
 * `id`, `type` and `tenantId` are required: a request that reaches the
 * authorization phase without a tenant is a cross-tenant data-exposure hazard,
 * so an actor missing one is rejected rather than patched up.
 *
 * `roles`, `permissions` and `attributes` default to empty when absent, because
 * empty is the safe default — every role or permission requirement then denies.
 * A value that is present but of the wrong type is still rejected, since that
 * indicates a genuine bug in the strategy.
 *
 * @returns the normalized actor, or the reasons it was rejected.
 */
export function validateActor(
  candidate: unknown,
): { ok: true; actor: AuthenticatedActor } | { ok: false; reasons: string[] } {
  if (!isPlainObject(candidate)) {
    return { ok: false, reasons: ['actor must be a plain object'] };
  }

  const reasons: string[] = [];

  if (!isNonBlankString(candidate.id)) {
    reasons.push('`id` must be a non-empty string');
  }
  if (!isNonBlankString(candidate.type)) {
    reasons.push('`type` must be a non-empty string');
  }
  if (!isUsableTenantId(candidate.tenantId)) {
    reasons.push('`tenantId` must be a non-empty string or a finite number');
  }
  if (candidate.roles !== undefined && !Array.isArray(candidate.roles)) {
    reasons.push('`roles` must be an array when present');
  }
  if (
    candidate.permissions !== undefined &&
    !Array.isArray(candidate.permissions)
  ) {
    reasons.push('`permissions` must be an array when present');
  }
  if (
    candidate.attributes !== undefined &&
    !isPlainObject(candidate.attributes)
  ) {
    reasons.push('`attributes` must be a plain object when present');
  }

  if (reasons.length > 0) return { ok: false, reasons };

  const actor = {
    ...candidate,
    id: candidate.id as string,
    type: candidate.type as string,
    tenantId: candidate.tenantId as string | number,
    roles: Object.freeze([...((candidate.roles as unknown[]) ?? [])]),
    permissions: Object.freeze([
      ...((candidate.permissions as unknown[]) ?? []),
    ]),
    attributes: Object.freeze({
      ...((candidate.attributes as Record<string, unknown>) ?? {}),
    }),
  } as unknown as AuthenticatedActor;

  // Frozen, including `attributes`, so nothing after the guard can change what
  // roles, permissions and ABAC policies were checked against.
  return { ok: true, actor: Object.freeze(actor) };
}
