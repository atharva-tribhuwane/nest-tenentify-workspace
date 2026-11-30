import { ExecutionContext } from '@nestjs/common';
import { ActorNotFoundError } from '../common/exceptions/tenentify.exceptions';
import { extractCurrentActor } from './current-actor.decorator';

function contextWith(request: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('@CurrentActor()', () => {
  const actor = {
    id: 'u1',
    type: 'user',
    tenantId: 't1',
    roles: ['ADMIN'],
    permissions: [],
    attributes: {},
  };

  it('returns the actor the guard attached', () => {
    expect(extractCurrentActor(undefined, contextWith({ actor }))).toBe(actor);
  });

  it.each([
    ['tenantId', 't1'],
    ['id', 'u1'],
    ['type', 'user'],
  ])('returns the %s field when asked for it', (field, expected) => {
    expect(extractCurrentActor(field as never, contextWith({ actor }))).toBe(
      expected,
    );
  });

  // Injecting `undefined` is the dangerous option: downstream checks written
  // with optional chaining read it as "an actor with no roles" and carry on.
  it('throws when no actor is attached (regression: BUG-14)', () => {
    expect(() => extractCurrentActor(undefined, contextWith({}))).toThrow(
      ActorNotFoundError,
    );
  });

  it('throws when there is no request at all', () => {
    expect(() =>
      extractCurrentActor(undefined, contextWith(undefined)),
    ).toThrow(ActorNotFoundError);
  });

  it('throws rather than returning undefined for a field', () => {
    expect(() => extractCurrentActor('tenantId', contextWith({}))).toThrow(
      ActorNotFoundError,
    );
  });
});
