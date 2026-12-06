# nest-tenentify

A small, production-minded multi-tenant + auth toolkit for NestJS.

- **Authentication orchestration** via pluggable strategies (`IAuthStrategy`)
- **RBAC** via `@RequireRoles(...)`
- **Granular permissions** via `@RequirePermissions(...)`
- **Policies (ABAC / custom rules)** via `@CheckPolicies(...)` — function or DI class
- **Tenant isolation** via `AsyncLocalStorage` (`TenantContext`)

No runtime dependencies. `@nestjs/common`, `@nestjs/core`, `reflect-metadata`
and `rxjs` are peer dependencies, resolved from your own tree.

> **Upgrading from 1.0.0?** 1.0.0 contains authorization-bypass defects and
> could not boot with `isGlobalGuard: true` at all. See
> [Migrating from 1.0.0](#migrating-from-100) and the
> [security audit](https://github.com/atharva-tribhuwane/nest-tenentify-workspace/blob/main/docs/security/SECURITY-AUDIT.md).

## Install

```bash
npm i nest-tenentify
```

Requires Node 20.11+ and NestJS 10 or 11.

## Setup

```ts
import { Module } from '@nestjs/common';
import { NestTenentifyModule } from 'nest-tenentify';
import { JwtAuthStrategy } from './auth/jwt.strategy';

@Module({
  imports: [
    NestTenentifyModule.register({
      strategies: [JwtAuthStrategy],
      isGlobalGuard: true,
    }),
  ],
})
export class AppModule {}
```

`isGlobalGuard: true` is the recommended setting: every route is protected by
default and you exempt routes explicitly with `@AllowAnonymous()`. The
alternative — `false` plus `@UseGuards(TenentifyGuard)` per controller — means a
controller added later is unprotected until someone remembers to guard it.

`register()` validates its options and throws during startup on an empty or
malformed `strategies` list, rather than booting into a state where every
request answers 401 for no visible reason.

### Options

| Option                | Default    | Description                                                                                                               |
| --------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------- |
| `strategies`          | _required_ | Strategy classes, tried in order. Must be non-empty.                                                                      |
| `isGlobalGuard`       | `false`    | Register `TenentifyGuard` application-wide.                                                                               |
| `autoBindInterceptor` | `true`     | Bind `TenantContextInterceptor` application-wide. Leave this on — it is what carries the tenant scope into your handlers. |

## Writing a strategy

Return an `AuthenticatedActor` when you can authenticate the request, or `null`
when the strategy does not apply so the next one gets a turn.

```ts
import { Injectable } from '@nestjs/common';
import { AuthenticatedActor, IAuthStrategy } from 'nest-tenentify';

@Injectable()
export class ApiKeyStrategy implements IAuthStrategy {
  readonly name = 'api-key';

  async authenticate(request: unknown): Promise<AuthenticatedActor | null> {
    const req = request as { headers?: Record<string, string | undefined> };
    const apiKey = req.headers?.['x-api-key'];
    if (!apiKey) return null;

    const key = await this.keys.verify(apiKey); // your verification
    if (!key) return null;

    return {
      id: key.id,
      type: 'service',
      tenantId: key.tenantId,
      roles: ['SERVICE'],
      permissions: ['reports:read'],
      attributes: {},
    };
  }
}
```

**`id`, `type` and `tenantId` are required.** The guard rejects an actor missing
any of them with a 401 and logs the reason — an actor with no tenant would
otherwise be authorized with an undefined tenant scope, which is a cross-tenant
read waiting to happen. `roles`, `permissions` and `attributes` default to empty
when absent.

The actor the guard hands downstream is **frozen**, so nothing later in the
request can escalate it by mutating `roles`.

### Throwing from a strategy

Throwing is meaningful, not just an error path:

| What you throw                               | What happens                                                 |
| -------------------------------------------- | ------------------------------------------------------------ |
| `UnauthorizedException` (401)                | Treated as "not my request" — the next strategy is tried     |
| Any other `HttpException` (403, 423, 429, …) | A deliberate decision; short-circuits and reaches the client |
| Anything else                                | Logged at error level, and the chain continues               |

That last row matters: an unreachable JWKS endpoint would otherwise look
identical to a bad password, with nothing in the logs.

## Decorators

### `@AllowAnonymous()`

The escape hatch for login, signup and health routes under a global guard.
Skips authentication _and_ authorization.

```ts
@Controller('auth')
export class AuthController {
  @Post('login')
  @AllowAnonymous()
  login(@Body() dto: LoginDto) {}
}
```

Applied to a controller it exempts every route in it, and a method cannot opt
back in. `@CurrentActor()` does not work on an anonymous route.

### `@RequireRoles(...)` — the actor needs **any one** of these

```ts
@Get()
@RequireRoles('ADMIN', 'OWNER')
adminOnly() {}
```

### `@RequirePermissions(...)` — the actor needs **all** of these

```ts
@Post()
@RequirePermissions('reports:write', 'reports:publish')
create() {}
```

### Controller and method requirements both apply

Both levels are enforced independently. A method cannot weaken what its
controller declared:

```ts
@Controller('billing')
@RequireRoles('FINANCE') // enforced on every route below
export class BillingController {
  @Get('invoices')
  @RequireRoles('FINANCE_ADMIN') // AND this, not instead of it
  invoices() {}
}
```

Calling any of these with no arguments throws at startup — an empty requirement
reads like a check but permits everyone.

### `@CurrentActor()`

```ts
@Get('me')
me(@CurrentActor() actor: AuthenticatedActor) {
  return actor;
}

@Get('tenant')
tenant(@CurrentActor('tenantId') tenantId: string) {
  return { tenantId };
}
```

Throws `ActorNotFoundError` when no actor is attached, rather than injecting
`undefined`. An absent actor means the guard did not run for the route, and
`undefined` is the dangerous outcome — a check like
`if (actor?.roles.includes('ADMIN'))` reads it as "an actor with no roles" and
carries on.

## Policies

Every listed policy must return **exactly `true`**. A truthy non-boolean denies
— including a promise you forgot to `await`, which is always truthy and would
otherwise grant access to everyone.

Controller-level and method-level policies are both evaluated.

### Function policy

```ts
const isInternal = (actor: AuthenticatedActor) =>
  actor.attributes?.['isInternal'] === true;

@Get()
@CheckPolicies(isInternal)
internalOnly() {}
```

### Class policy

```ts
@Injectable()
export class CanReadBillingPolicy implements IPolicyHandler {
  constructor(private readonly billing: BillingService) {}

  async handle(actor: AuthenticatedActor, ctx: ExecutionContext): Promise<boolean> {
    return this.billing.isSubscribed(actor.tenantId);
  }
}

@Get()
@CheckPolicies(CanReadBillingPolicy)
invoices() {}
```

Registering the policy in your module's `providers` is recommended so its own
dependencies are injected. If it is not registered, the guard constructs it
directly rather than failing the request.

Prefer `handle(...)` as a method over `handle = () => ...` as an instance field.
Both work, but the prototype form is detected more reliably.

## Tenant context

```ts
@Injectable()
export class OrdersService {
  constructor(private readonly tenantContext: TenantContext) {}

  async listOrders() {
    const tenantId = this.tenantContext.getTenantIdOrThrow();
    return this.repo.find({ where: { tenantId } });
  }
}
```

**Use `getTenantIdOrThrow()` in repositories, not `getTenantId()`.** It turns a
missing scope into a crash instead of a query across every tenant's rows —
TypeORM and Prisma both treat `where: { tenantId: undefined }` as "no
condition".

| Method                 | Description                                                                  |
| ---------------------- | ---------------------------------------------------------------------------- |
| `getTenantId()`        | The tenant in scope, or `undefined`                                          |
| `getTenantIdOrThrow()` | The tenant in scope, or throws `TenantContextUnavailableError`               |
| `hasTenant()`          | Whether a tenant is in scope                                                 |
| `run(tenantId, cb)`    | Runs `cb` with `tenantId` in scope — for queue consumers, cron jobs, scripts |
| `exit(cb)`             | Runs `cb` with no tenant in scope, for a deliberate cross-tenant query       |

`run()` rejects an empty, blank, `NaN` or non-string/number tenant id.

### Outside an HTTP request

```ts
await this.tenantContext.run(job.tenantId, async () => {
  await this.orders.reconcile();
});
```

### How the scope reaches your handler

`TenantContextInterceptor`, bound for you by the module, wraps the route handler
so it executes inside the scope. A guard cannot do this alone:
`AsyncLocalStorage.run()` inside a guard ends its scope before the handler is
invoked, and `enterWith()` does not propagate out of the guard's async context.

For extra isolation you can mount `TenantContextMiddleware`, which establishes
the store at the very start of the request:

```ts
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantContextMiddleware).forRoutes('*path'); // '*' on Express 4
  }
}
```

## Errors

| Error                           | Extends                 | When                                              |
| ------------------------------- | ----------------------- | ------------------------------------------------- |
| `TenentifyConfigurationError`   | `Error`                 | Bad module options or decorator usage, at startup |
| `InvalidActorError`             | `UnauthorizedException` | A strategy returned an unusable actor             |
| `ActorNotFoundError`            | `UnauthorizedException` | `@CurrentActor()` with no actor on the request    |
| `AuthorizationDeniedError`      | `ForbiddenException`    | A declared requirement was not met                |
| `TenantContextUnavailableError` | `Error`                 | Tenant read with no tenant in scope               |

`TenantContextUnavailableError` is deliberately not an `HttpException`: reaching
it means a repository was about to run unscoped, which should surface as a 500
and a stack trace.

## Migrating from 1.0.0

1.0.0 could not boot with `isGlobalGuard: true`, so most consumers were on
`isGlobalGuard: false`. Changes that may affect you:

- **Policies must return exactly `true`.** A policy returning a truthy
  non-boolean now denies. Check for an unawaited promise.
- **Controller-level requirements are now enforced** in addition to
  method-level ones. A route that relied on a method decorator overriding its
  controller will now be stricter.
- **Strategies must return `id`, `type` and `tenantId`.** An actor missing any
  of them is rejected with a 401.
- **Empty decorators throw at startup.** `@RequireRoles()` with no arguments is
  now a configuration error.
- **`@CurrentActor()` throws** instead of injecting `undefined` when the guard
  has not run.
- **`@AllowAnonymous()` is required** for login and health routes once you turn
  on `isGlobalGuard`.
- **A non-401 `HttpException` from a strategy now propagates** instead of being
  swallowed into a generic 401.
- **The actor is frozen.** Code that mutated `request.actor` will throw.
- **Deep imports no longer resolve.** Import from `nest-tenentify`.

## Public API

```ts
import {
  NestTenentifyModule,
  TenentifyGuard,
  TenantContext,
  TenantContextInterceptor,
  TenantContextMiddleware,
  CurrentActor,
  RequireRoles,
  RequirePermissions,
  CheckPolicies,
  AllowAnonymous,
  type AuthenticatedActor,
  type IAuthStrategy,
  type IPolicyHandler,
  type Policy,
  type TenentifyModuleOptions,
  TenentifyConfigurationError,
  InvalidActorError,
  ActorNotFoundError,
  AuthorizationDeniedError,
  TenantContextUnavailableError,
} from 'nest-tenentify';
```

## Security

Report vulnerabilities privately — see
[SECURITY.md](https://github.com/atharva-tribhuwane/nest-tenentify-workspace/blob/main/SECURITY.md).
Releases are published from CI with provenance; verify with
`npm audit signatures`.

## License

MIT
