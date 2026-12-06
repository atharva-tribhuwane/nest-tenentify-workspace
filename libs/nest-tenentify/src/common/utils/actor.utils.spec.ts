import { isUsableTenantId, validateActor } from './actor.utils';

describe('isUsableTenantId', () => {
  it.each([
    ['a string', 'tenant_1', true],
    ['a numeric string', '42', true],
    ['zero', 0, true],
    ['a positive number', 7, true],
    ['a negative number', -1, true],
    ['an empty string', '', false],
    ['a blank string', '   ', false],
    ['NaN', Number.NaN, false],
    ['Infinity', Number.POSITIVE_INFINITY, false],
    ['null', null, false],
    ['undefined', undefined, false],
    ['a boolean', true, false],
    ['an object', {}, false],
    ['an array', [], false],
  ])('treats %s as %s', (_label, value, expected) => {
    expect(isUsableTenantId(value)).toBe(expected);
  });
});

describe('validateActor', () => {
  const base = {
    id: 'u1',
    type: 'user',
    tenantId: 't1',
    roles: ['ADMIN'],
    permissions: ['x:y'],
    attributes: { dept: 'finance' },
  };

  it('accepts a complete actor and preserves its fields', () => {
    const result = validateActor(base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.actor).toMatchObject(base);
  });

  it('freezes attributes so policy input cannot change after authorization (regression: BUG-25)', () => {
    const result = validateActor(base);
    if (!result.ok) throw new Error('expected a valid actor');
    const attributes = result.actor.attributes;
    expect(Object.isFrozen(attributes)).toBe(true);
    expect(() => {
      attributes.dept = 'engineering';
    }).toThrow();
  });

  it('does not freeze the object the strategy passed in', () => {
    const attributes = { dept: 'finance' };
    validateActor({ ...base, attributes });
    expect(Object.isFrozen(attributes)).toBe(false);
  });

  it('preserves extra fields a strategy attached', () => {
    const result = validateActor({ ...base, sessionId: 's1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect((result.actor as unknown as { sessionId: string }).sessionId).toBe(
      's1',
    );
  });

  it('defaults absent collections to empty', () => {
    const result = validateActor({ id: 'u1', type: 'user', tenantId: 't1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.actor.roles).toEqual([]);
    expect(result.actor.permissions).toEqual([]);
    expect(result.actor.attributes).toEqual({});
  });

  // Mutating the authorized actor is a privilege-escalation path, so the guard
  // hands downstream code something it cannot change.
  it('freezes the actor and its role and permission lists', () => {
    const result = validateActor(base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.isFrozen(result.actor)).toBe(true);
    expect(Object.isFrozen(result.actor.roles)).toBe(true);
    expect(Object.isFrozen(result.actor.permissions)).toBe(true);
  });

  it('copies the role list so later mutation of the source cannot leak in', () => {
    const roles = ['VIEWER'];
    const result = validateActor({ ...base, roles });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    roles.push('ADMIN');
    expect(result.actor.roles).toEqual(['VIEWER']);
  });

  it.each([
    ['a missing tenantId', { id: 'u1', type: 'user' }, 'tenantId'],
    ['a missing id', { type: 'user', tenantId: 't1' }, 'id'],
    ['a missing type', { id: 'u1', tenantId: 't1' }, 'type'],
    ['non-array roles', { ...base, roles: 'ADMIN' }, 'roles'],
    ['non-array permissions', { ...base, permissions: 'x' }, 'permissions'],
    ['non-object attributes', { ...base, attributes: 'nope' }, 'attributes'],
  ])('rejects %s and names the field', (_label, candidate, field) => {
    const result = validateActor(candidate);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reasons.join(' ')).toContain(field);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'actor'],
    ['a number', 1],
    ['an array', []],
  ])('rejects %s outright', (_label, candidate) => {
    const result = validateActor(candidate);
    expect(result.ok).toBe(false);
  });

  it('reports every problem at once', () => {
    const result = validateActor({});
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reasons).toHaveLength(3);
  });
});
