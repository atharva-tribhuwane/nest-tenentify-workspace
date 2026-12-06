import {
  ExecutionContext,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  Scope,
  UnauthorizedException,
} from '@nestjs/common';
import { ModuleRef, REQUEST, Reflector } from '@nestjs/core';
import { TenentifyConfigurationError } from '../../../common/exceptions/tenentify.exceptions';
import { TenentifyGuard } from './tenentify.guard';
import {
  runGuard,
  strategyReturning,
  VALID_ACTOR,
} from '../../../../test/helpers';
import {
  AllowAnonymous,
  RequirePermissions,
  RequireRoles,
} from '../../../decorators/auth.decorator';
import { CheckPolicies } from '../../../decorators/policy.decorator';
import { IPolicyHandler } from '../../../interfaces/policy.interface';
import { IAuthStrategy } from '../../../interfaces/auth.interface';
import { TenantContext } from '../../tenant/context/tenant-context.service';

describe('TenentifyGuard', () => {
  describe('authentication', () => {
    it('allows a request whose strategy returns a valid actor', async () => {
      const { allowed, error, request } = await runGuard();
      expect(error).toBeUndefined();
      expect(allowed).toBe(true);
      expect(request.actor).toMatchObject({
        id: 'user_1',
        tenantId: 'tenant_1',
      });
    });

    it('rejects with 401 when no strategy produces an actor', async () => {
      const { error } = await runGuard({ strategy: strategyReturning(null) });
      expect(error).toBeInstanceOf(UnauthorizedException);
    });

    it('falls through to the next strategy when the first returns null', async () => {
      const { allowed } = await runGuard({
        strategies: [strategyReturning(null), strategyReturning(VALID_ACTOR)],
      });
      expect(allowed).toBe(true);
    });

    it('freezes the actor so downstream code cannot escalate its roles', async () => {
      const { request } = await runGuard();
      const actor = request.actor as { roles: string[] };
      expect(() => actor.roles.push('SUPERADMIN')).toThrow();
      expect(actor.roles).toEqual(['ADMIN']);
    });
  });

  // BUG-06: an actor missing `tenantId` was accepted, attached to the request and
  // authorized with an undefined tenant scope.
  describe('actor validation (regression: BUG-06)', () => {
    it.each([
      ['no tenantId', { id: 'u', type: 'user' }],
      ['empty tenantId', { id: 'u', type: 'user', tenantId: '' }],
      ['blank tenantId', { id: 'u', type: 'user', tenantId: '   ' }],
      ['NaN tenantId', { id: 'u', type: 'user', tenantId: Number.NaN }],
      ['null tenantId', { id: 'u', type: 'user', tenantId: null }],
      ['no id', { type: 'user', tenantId: 't1' }],
      ['empty id', { id: '', type: 'user', tenantId: 't1' }],
      ['no type', { id: 'u', tenantId: 't1' }],
      [
        'roles not an array',
        { id: 'u', type: 'user', tenantId: 't1', roles: 'ADMIN' },
      ],
      ['a string instead of an object', 'not-an-actor'],
      ['a number instead of an object', 42],
    ])('rejects an actor with %s', async (_label, candidate) => {
      const { error, allowed, request } = await runGuard({
        strategy: strategyReturning(candidate),
      });
      expect(allowed).toBeUndefined();
      expect(error).toBeInstanceOf(UnauthorizedException);
      expect(request.actor).toBeUndefined();
    });

    it('accepts a numeric tenantId', async () => {
      const { allowed, request } = await runGuard({
        strategy: strategyReturning({ ...VALID_ACTOR, tenantId: 7 }),
      });
      expect(allowed).toBe(true);
      expect((request.actor as { tenantId: number }).tenantId).toBe(7);
    });

    it('defaults absent roles and permissions to empty rather than rejecting', async () => {
      const { allowed, request } = await runGuard({
        strategy: strategyReturning({ id: 'u', type: 'user', tenantId: 't1' }),
      });
      expect(allowed).toBe(true);
      expect(request.actor).toMatchObject({
        roles: [],
        permissions: [],
        attributes: {},
      });
    });
  });

  // BUG-09: every strategy error was swallowed, so a deliberate "account locked"
  // decision was flattened into a generic 401.
  describe('strategy errors (regression: BUG-09)', () => {
    it('propagates a non-401 HttpException from a strategy', async () => {
      const locked: IAuthStrategy = {
        name: 'locked',
        authenticate: async () => {
          throw new HttpException('Account locked', 423);
        },
      };
      const { error } = await runGuard({ strategy: locked });
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(423);
    });

    it('treats a 401 from a strategy as "not mine" and tries the next one', async () => {
      const notMine: IAuthStrategy = {
        name: 'not-mine',
        authenticate: async () => {
          throw new UnauthorizedException();
        },
      };
      const { allowed } = await runGuard({
        strategies: [notMine, strategyReturning(VALID_ACTOR)],
      });
      expect(allowed).toBe(true);
    });

    it('logs and continues past an unexpected strategy error', async () => {
      const spy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const broken: IAuthStrategy = {
        name: 'broken',
        authenticate: async () => {
          throw new Error('key server unreachable');
        },
      };
      const { allowed } = await runGuard({
        strategies: [broken, strategyReturning(VALID_ACTOR)],
      });
      expect(allowed).toBe(true);
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  describe('roles', () => {
    it('allows an actor holding one of the required roles', async () => {
      const { allowed } = await runGuard({
        methodDecorators: [RequireRoles('ADMIN', 'OWNER')],
      });
      expect(allowed).toBe(true);
    });

    it('denies an actor holding none of the required roles', async () => {
      const { error } = await runGuard({
        methodDecorators: [RequireRoles('OWNER')],
      });
      expect(error).toBeInstanceOf(ForbiddenException);
    });

    // BUG-05 (roles): a method-level requirement replaced the controller's.
    it('enforces the controller requirement as well as the method one', async () => {
      const { error } = await runGuard({
        classDecorators: [RequireRoles('OWNER')],
        methodDecorators: [RequireRoles('ADMIN')],
      });
      expect(error).toBeInstanceOf(ForbiddenException);
    });

    it('allows when both levels are satisfied', async () => {
      const { allowed } = await runGuard({
        classDecorators: [RequireRoles('ADMIN')],
        methodDecorators: [RequireRoles('ADMIN', 'EDITOR')],
      });
      expect(allowed).toBe(true);
    });
  });

  describe('permissions', () => {
    it('requires every listed permission', async () => {
      const { error } = await runGuard({
        methodDecorators: [RequirePermissions('reports:read', 'reports:write')],
      });
      expect(error).toBeInstanceOf(ForbiddenException);
    });

    it('allows when all listed permissions are held', async () => {
      const { allowed } = await runGuard({
        methodDecorators: [RequirePermissions('reports:read')],
      });
      expect(allowed).toBe(true);
    });

    it('enforces the controller requirement as well as the method one', async () => {
      const { error } = await runGuard({
        classDecorators: [RequirePermissions('billing:read')],
        methodDecorators: [RequirePermissions('reports:read')],
      });
      expect(error).toBeInstanceOf(ForbiddenException);
    });
  });

  describe('policies', () => {
    it('allows when a function policy returns true', async () => {
      const { allowed } = await runGuard({
        methodDecorators: [CheckPolicies(() => true)],
      });
      expect(allowed).toBe(true);
    });

    it('denies when a function policy returns false', async () => {
      const { error } = await runGuard({
        methodDecorators: [CheckPolicies(() => false)],
      });
      expect(error).toBeInstanceOf(ForbiddenException);
    });

    // BUG-04: `if (!result)` let any truthy value stand in for consent.
    it.each([
      ['a non-empty string', 'yes'],
      ['an object', {}],
      ['an array', []],
      ['a number', 1],
    ])(
      'denies when a policy returns %s instead of true (regression: BUG-04)',
      async (_l, value) => {
        const { error, allowed } = await runGuard({
          methodDecorators: [CheckPolicies((() => value) as never)],
        });
        expect(allowed).toBeUndefined();
        expect(error).toBeInstanceOf(ForbiddenException);
      },
    );

    // BUG-05: a method-level @CheckPolicies silently discarded the controller's,
    // so a controller-wide guard rail could be bypassed by adding any policy.
    it('still enforces a controller policy when the method declares its own (regression: BUG-05)', async () => {
      const { error, allowed } = await runGuard({
        classDecorators: [CheckPolicies(() => false)],
        methodDecorators: [CheckPolicies(() => true)],
      });
      expect(allowed).toBeUndefined();
      expect(error).toBeInstanceOf(ForbiddenException);
    });

    it('evaluates a registered class policy', async () => {
      @Injectable()
      class AllowPolicy implements IPolicyHandler {
        handle() {
          return true;
        }
      }
      const { allowed } = await runGuard({
        methodDecorators: [CheckPolicies(AllowPolicy)],
        providers: [AllowPolicy],
      });
      expect(allowed).toBe(true);
    });

    // BUG-03: a class whose `handle` is an instance field was mistaken for a
    // plain function and called without `new`, producing a TypeError (500).
    it('evaluates a class policy whose handle is an instance field (regression: BUG-03)', async () => {
      @Injectable()
      class ArrowPolicy implements IPolicyHandler {
        handle = async () => false;
      }
      const { error } = await runGuard({
        methodDecorators: [CheckPolicies(ArrowPolicy)],
        providers: [ArrowPolicy],
      });
      expect(error).toBeInstanceOf(ForbiddenException);
      expect(error).not.toBeInstanceOf(TypeError);
    });

    // BUG-07: moduleRef.get() threw UnknownElementException for any policy the
    // consumer had not registered as a provider.
    it('instantiates a policy class that was never registered (regression: BUG-07)', async () => {
      @Injectable()
      class UnregisteredPolicy implements IPolicyHandler {
        handle() {
          return true;
        }
      }
      const { allowed, error } = await runGuard({
        methodDecorators: [CheckPolicies(UnregisteredPolicy)],
        providers: [],
      });
      expect(error).toBeUndefined();
      expect(allowed).toBe(true);
    });

    it('builds an unregistered policy once and reuses it (regression: BUG-26)', async () => {
      let instances = 0;
      class UnregisteredPolicy implements IPolicyHandler {
        constructor() {
          instances++;
        }
        handle() {
          return true;
        }
      }
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      const { allowed } = await runGuard({
        methodDecorators: [CheckPolicies(UnregisteredPolicy)],
        repeat: 3,
      });

      expect(allowed).toBe(true);
      expect(instances).toBe(1);
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });

    it('gives a request-scoped policy the current request (regression: BUG-23)', async () => {
      let injected: unknown;
      @Injectable({ scope: Scope.REQUEST })
      class RequestScopedPolicy implements IPolicyHandler {
        constructor(@Inject(REQUEST) private readonly req: unknown) {}
        handle() {
          injected = this.req;
          return true;
        }
      }

      const { allowed, request } = await runGuard({
        methodDecorators: [CheckPolicies(RequestScopedPolicy)],
        providers: [RequestScopedPolicy],
      });

      expect(allowed).toBe(true);
      expect(injected).toBe(request);
    });

    it('lets an error thrown inside a policy propagate', async () => {
      const boom = () => {
        throw new Error('policy exploded');
      };
      const { error } = await runGuard({
        methodDecorators: [CheckPolicies(boom as never)],
      });
      expect(error?.message).toBe('policy exploded');
    });

    it('receives the actor and can read the tenant scope', async () => {
      let seenTenant: unknown;
      const policy = () => {
        seenTenant = new TenantContext().getTenantId();
        return true;
      };
      const { allowed } = await runGuard({
        methodDecorators: [CheckPolicies(policy)],
      });
      expect(allowed).toBe(true);
      expect(seenTenant).toBe('tenant_1');
    });
  });

  describe('@AllowAnonymous()', () => {
    it('skips authentication entirely', async () => {
      const { allowed, request } = await runGuard({
        strategy: strategyReturning(null),
        methodDecorators: [AllowAnonymous()],
      });
      expect(allowed).toBe(true);
      expect(request.actor).toBeUndefined();
    });

    it('applies to a whole controller', async () => {
      const { allowed } = await runGuard({
        strategy: strategyReturning(null),
        classDecorators: [AllowAnonymous()],
      });
      expect(allowed).toBe(true);
    });

    it('lets a method opt out of its controller requirements', async () => {
      const { allowed } = await runGuard({
        strategy: strategyReturning(null),
        classDecorators: [RequireRoles('ADMIN')],
        methodDecorators: [AllowAnonymous()],
      });
      expect(allowed).toBe(true);
    });

    // BUG-21: an anonymous controller silently skipped its methods' requirements.
    it.each([
      ['roles', RequireRoles('ADMIN'), '@RequireRoles()'],
      ['permissions', RequirePermissions('a:b'), '@RequirePermissions()'],
      ['policies', CheckPolicies(() => true), '@CheckPolicies()'],
    ])(
      'fails startup when an anonymous controller has a method with %s (regression: BUG-21)',
      async (_label, requirement, named) => {
        await expect(
          runGuard({
            classDecorators: [AllowAnonymous()],
            methodDecorators: [requirement],
          }),
        ).rejects.toThrow(named);
      },
    );

    it('fails startup when one method is both anonymous and restricted (regression: BUG-21)', async () => {
      await expect(
        runGuard({
          methodDecorators: [AllowAnonymous(), RequireRoles('ADMIN')],
        }),
      ).rejects.toThrow(TenentifyConfigurationError);
    });

    it('also denies at request time if the route was never validated (regression: BUG-21)', async () => {
      @AllowAnonymous()
      class Unscanned {
        @RequireRoles('ADMIN')
        admin() {}
      }
      const guard = new TenentifyGuard(
        new Reflector(),
        new TenantContext(),
        {} as ModuleRef,
        [],
      );
      const context = {
        getHandler: () => Unscanned.prototype.admin,
        getClass: () => Unscanned,
      } as unknown as ExecutionContext;

      await expect(guard.canActivate(context)).rejects.toThrow(
        'Unscanned.admin is @AllowAnonymous() but also declares @RequireRoles()',
      );
    });
  });

  // BUG-02 is about the scope reaching the HANDLER, which a guard cannot do on
  // its own. That is covered end-to-end over real HTTP in
  // test/tenant-scope.e2e.spec.ts, and at the unit level in the interceptor's
  // own spec. What the guard must do is make the tenant readable for the rest of
  // its own pipeline, which the policy test above asserts.
  describe('tenant scope within the guard pipeline', () => {
    it('establishes the tenant before policies are evaluated', async () => {
      const seen: unknown[] = [];
      const { allowed } = await runGuard({
        methodDecorators: [
          CheckPolicies(() => {
            seen.push(new TenantContext().getTenantId());
            return true;
          }),
        ],
      });
      expect(allowed).toBe(true);
      expect(seen).toEqual(['tenant_1']);
    });
  });
});
