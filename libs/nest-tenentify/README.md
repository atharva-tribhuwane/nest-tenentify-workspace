# nest-tenentify

Authentication, authorization and tenant isolation for multi-tenant NestJS
applications.

One guard answers three questions for every request — who is calling, which
tenant they belong to, and whether they may do this — and the tenant then
follows the request into your services so every query can be scoped to it.

- **Pluggable authentication.** Bring your own strategies (JWT, API key,
  session, mTLS). They are tried in order; the first to return an actor wins.
- **Roles, permissions and policies.** `@RequireRoles()`, `@RequirePermissions()`
  and `@CheckPolicies()` for RBAC, fine-grained permissions and ABAC rules.
- **Tenant context.** `TenantContext` exposes the current tenant to any service,
  backed by `AsyncLocalStorage`, with no request-scoped providers.
- **Fails closed.** Unknown or malformed input denies; misconfiguration stops
  the application at startup.
- **No runtime dependencies.** Only NestJS peer dependencies.

## Contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Quick start](#quick-start)
- [How a request is processed](#how-a-request-is-processed)
- [Configuration](#configuration)
- [Authentication strategies](#authentication-strategies)
- [Authorization](#authorization)
- [Accessing the actor](#accessing-the-actor)
- [Tenant context](#tenant-context)
- [Errors and status codes](#errors-and-status-codes)
- [Limitations](#limitations)
- [Migrating from 1.0.0](#migrating-from-100)
- [API reference](#api-reference)
- [Security](#security)

## Requirements

| Dependency         | Version          |
| ------------------ | ---------------- |
| Node.js            | 20.11 or later   |
| `@nestjs/common`   | 10.x or 11.x     |
| `@nestjs/core`     | 10.x or 11.x     |
| `reflect-metadata` | 0.1.13+ or 0.2.x |
| `rxjs`             | 7.x              |

## Installation

```bash
npm install nest-tenentify
```

## Quick start

**1. Write a strategy** that turns a request into an actor, or returns `null`
when it does not apply.

```ts
import { Injectable } from '@nestjs/common';
import { AuthenticatedActor, IAuthStrategy } from 'nest-tenentify';

@Injectable()
export class JwtStrategy implements IAuthStrategy {
  readonly name = 'jwt';

  constructor(private readonly jwt: JwtService) {}

  async authenticate(request: unknown): Promise<AuthenticatedActor | null> {
    const header = (request as { headers: Record<string, string | undefined> })
      .headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;

    const claims = await this.jwt.verifyAsync(header.slice(7));
    return {
      id: claims.sub,
      type: 'user',
      tenantId: claims.tenantId,
      roles: claims.roles ?? [],
      permissions: claims.permissions ?? [],
      attributes: {},
    };
  }
}
```

**2. Register the module.**

```ts
import { Module } from '@nestjs/common';
import { NestTenentifyModule } from 'nest-tenentify';

@Module({
  imports: [
    NestTenentifyModule.register({
      strategies: [JwtStrategy],
      isGlobalGuard: true,
    }),
  ],
})
export class AppModule {}
```

**3. Protect routes and read the tenant.**

```ts
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @RequirePermissions('orders:read')
  list() {
    return this.orders.list();
  }
}

@Injectable()
export class OrdersService {
  constructor(private readonly tenant: TenantContext) {}

  list() {
    return this.repo.find({
      where: { tenantId: this.tenant.getTenantIdOrThrow() },
    });
  }
}
```

**4. Open the routes that must stay public.**

```ts
@Controller('auth')
export class AuthController {
  @Post('login')
  @AllowAnonymous()
  login(@Body() dto: LoginDto) {}
}
```

## How a request is processed

1. **Anonymous check.** An `@AllowAnonymous()` route skips every step below.
2. **Authentication.** Strategies run in registration order until one returns an
   actor. If none does, the request gets `401`.
3. **Validation.** The actor is checked (`id`, `type` and `tenantId` are
   required), normalized and frozen, then attached to the request.
4. **Tenant scope.** The actor's `tenantId` becomes the current tenant.
5. **Roles**, then **permissions**, then **policies**. The first failure ends
   the request with `403`.
6. **Handler.** `TenantContextInterceptor` runs your handler inside the tenant
   scope, so services and repositories it calls can read the tenant.

## Configuration

```ts
NestTenentifyModule.register(options: TenentifyModuleOptions)
```

| Option                | Type                    | Default    | Description                                                                                  |
| --------------------- | ----------------------- | ---------- | -------------------------------------------------------------------------------------------- |
| `strategies`          | `Type<IAuthStrategy>[]` | _required_ | Strategy classes, tried in order. Must be non-empty and contain no duplicates.               |
| `isGlobalGuard`       | `boolean`               | `false`    | Apply `TenentifyGuard` to every route.                                                       |
| `autoBindInterceptor` | `boolean`               | `true`     | Apply `TenantContextInterceptor` to every route. Without it, handlers do not see the tenant. |

The module is global, so `TenantContext` and `TenentifyGuard` can be injected
anywhere. Invalid options throw `TenentifyConfigurationError` at startup.

### Global guard or per-controller guard

`isGlobalGuard: true` is recommended. Every route is protected by default and
public routes are opted out explicitly with `@AllowAnonymous()`, so a newly
added controller cannot be left open by accident.

With `isGlobalGuard: false`, apply the guard yourself:

```ts
@Controller('reports')
@UseGuards(TenentifyGuard)
export class ReportsController {}
```

### Optional middleware

`TenantContextMiddleware` creates an isolated tenant store at the very start of
each request. The library works without it; mount it if other middleware or
global interceptors registered with `app.useGlobalInterceptors()` need the
tenant scope too.

```ts
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantContextMiddleware).forRoutes('*path'); // '*' on Express 4
  }
}
```

## Authentication strategies

A strategy implements `IAuthStrategy`:

```ts
interface IAuthStrategy {
  readonly name: string;
  authenticate(
    request: unknown,
  ): Promise<AuthenticatedActor | null> | AuthenticatedActor | null;
}
```

Strategies are ordinary providers, so they can inject services. Register them
only through `strategies`; the module provides them for you.

### The actor

```ts
interface AuthenticatedActor<TRole, TPermission, TTenantId, TAttributes> {
  id: string;
  type: string; // 'user', 'service', ...
  tenantId: TTenantId; // string | number
  roles: readonly TRole[];
  permissions: readonly TPermission[];
  attributes: TAttributes; // input for ABAC policies
}
```

| Field                  | Rule                                         |
| ---------------------- | -------------------------------------------- |
| `id`, `type`           | Required, non-empty strings.                 |
| `tenantId`             | Required. Non-empty string or finite number. |
| `roles`, `permissions` | Optional arrays. Default to `[]`.            |
| `attributes`           | Optional plain object. Defaults to `{}`.     |

An actor that breaks these rules is rejected with `401` and the reason is
logged. The accepted actor is frozen, including `roles`, `permissions` and
`attributes`, so nothing after the guard can change what was authorized.

Use the generics to get autocompletion for your own roles and permissions:

```ts
type AppActor = AuthenticatedActor<
  'ADMIN' | 'MEMBER',
  `orders:${'read' | 'write'}`
>;
```

### Returning and throwing

| Strategy outcome                              | Result                                               |
| --------------------------------------------- | ---------------------------------------------------- |
| Returns an actor                              | Authenticated; no further strategies run.            |
| Returns `null` or `undefined`                 | The next strategy is tried.                          |
| Throws `UnauthorizedException`                | Treated as "not mine"; the next strategy is tried.   |
| Throws any other `HttpException` (403, 429 …) | Sent to the client as is; no further strategies run. |
| Throws anything else                          | Logged as an error; the next strategy is tried.      |

If no strategy produces an actor, the response is `401`.

## Authorization

### `@RequireRoles(...roles)`

The actor needs **at least one** of the roles.

```ts
@Get()
@RequireRoles('ADMIN', 'OWNER')
settings() {}
```

### `@RequirePermissions(...permissions)`

The actor needs **every** permission.

```ts
@Post()
@RequirePermissions('reports:write', 'reports:publish')
publish() {}
```

### `@CheckPolicies(...policies)`

Every policy must return exactly `true`. Any other value, including a truthy
non-boolean or an un-awaited promise, denies.

A policy is either a function:

```ts
const isInternal = (actor: AuthenticatedActor) =>
  actor.attributes['isInternal'] === true;

@Get()
@CheckPolicies(isInternal)
internalOnly() {}
```

or a class, which can inject dependencies:

```ts
@Injectable()
export class CanReadBillingPolicy implements IPolicyHandler {
  constructor(private readonly billing: BillingService) {}

  handle(actor: AuthenticatedActor, ctx: ExecutionContext) {
    return this.billing.isSubscribed(actor.tenantId);
  }
}

@Get('invoices')
@CheckPolicies(CanReadBillingPolicy)
invoices() {}
```

Register policy classes in a module's `providers`. Request-scoped policies
(`Scope.REQUEST`) are supported and receive the current request through
`@Inject(REQUEST)`. An unregistered class is created once, reused, and a warning
is logged.

Policies run after the tenant scope is set, so they can use `TenantContext`.

### `@AllowAnonymous()`

Marks a route, or every route of a controller, as public. Authentication and
authorization are skipped, so `@CurrentActor()` is not available.

```ts
@Controller('users')
@RequireRoles('ADMIN')
export class UsersController {
  @Post('invite/accept')
  @AllowAnonymous() // exempt from the controller's role requirement
  acceptInvite() {}
}
```

An anonymous route must not also declare requirements. These fail at startup
with `TenentifyConfigurationError`, because the requirements would never be
checked:

```ts
@Controller('admin')
@AllowAnonymous()
export class AdminController {
  @Get()
  @RequireRoles('ADMIN') // error: would never run
  dashboard() {}
}
```

### Combining controller and method requirements

Requirements on a controller and on its methods are **both** enforced. A method
can add requirements but cannot loosen its controller's.

```ts
@Controller('billing')
@RequireRoles('FINANCE')
export class BillingController {
  @Get('refunds')
  @RequireRoles('FINANCE_ADMIN') // needs FINANCE and FINANCE_ADMIN
  refunds() {}
}
```

Calling any requirement decorator with no arguments is a startup error.

## Accessing the actor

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

`@CurrentActor()` throws `ActorNotFoundError` (`401`) when the guard did not run
for the route, instead of injecting `undefined`.

## Tenant context

Inject `TenantContext` wherever you need the current tenant.

| Method                    | Description                                                    |
| ------------------------- | -------------------------------------------------------------- |
| `getTenantIdOrThrow()`    | The current tenant, or throws `TenantContextUnavailableError`. |
| `getTenantId()`           | The current tenant, or `undefined`.                            |
| `hasTenant()`             | Whether a tenant is in scope.                                  |
| `run(tenantId, callback)` | Runs `callback` with `tenantId` in scope.                      |
| `exit(callback)`          | Runs `callback` with no tenant in scope.                       |

Use `getTenantIdOrThrow()` when building queries. Most ORMs treat
`where: { tenantId: undefined }` as no condition at all, so a missing tenant
would otherwise read every tenant's rows.

### Outside HTTP requests

Queue consumers, cron jobs and scripts have no guard, so set the scope
explicitly. The scope lasts until the callback's promise settles.

```ts
await this.tenant.run(job.tenantId, async () => {
  await this.orders.reconcile();
});
```

`exit()` is for deliberate cross-tenant work such as admin reports. Keep it
rare and easy to find.

## Errors and status codes

| Situation                                      | Error                           | Status  |
| ---------------------------------------------- | ------------------------------- | ------- |
| No strategy produced an actor                  | `UnauthorizedException`         | 401     |
| A strategy returned an invalid actor           | `InvalidActorError`             | 401     |
| `@CurrentActor()` with no actor on the request | `ActorNotFoundError`            | 401     |
| A role, permission or policy check failed      | `AuthorizationDeniedError`      | 403     |
| Tenant read with no tenant in scope            | `TenantContextUnavailableError` | 500     |
| Invalid options or decorator usage             | `TenentifyConfigurationError`   | startup |

`TenantContextUnavailableError` is intentionally not an `HttpException`: it
means code tried to run an unscoped query, which should surface as a crash.

## Limitations

- **HTTP only.** The guard reads the request through `switchToHttp()`. GraphQL,
  WebSocket and microservice contexts are not supported yet.
- **No `registerAsync()`.** Inject `ConfigService` into your strategies to
  configure them.
- **A method cannot re-require authentication** inside an
  `@AllowAnonymous()` controller. Split the controller instead.
- **Register the module once.** It is global; registering it in several modules
  binds the guard more than once.

## Migrating from 1.0.0

- `isGlobalGuard: true` now works. Add `@AllowAnonymous()` to login, signup and
  health routes when you enable it.
- Controller requirements are now enforced together with method requirements,
  instead of being replaced by them.
- Policies must return exactly `true`.
- Strategies must return `id`, `type` and `tenantId`.
- Requirement decorators with no arguments, and anonymous routes with
  requirements, now fail at startup.
- `@CurrentActor()` throws instead of injecting `undefined`.
- A non-401 `HttpException` thrown by a strategy now reaches the client.
- The actor is frozen; code that modified `request.actor` will throw.
- Import everything from `nest-tenentify`; deep imports no longer resolve.

## API reference

| Export                                                                                                                                 | Kind        |
| -------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `NestTenentifyModule`                                                                                                                  | Module      |
| `TenentifyGuard`                                                                                                                       | Guard       |
| `TenantContext`                                                                                                                        | Service     |
| `TenantContextInterceptor`                                                                                                             | Interceptor |
| `TenantContextMiddleware`                                                                                                              | Middleware  |
| `AllowAnonymous`, `RequireRoles`, `RequirePermissions`, `CheckPolicies`, `CurrentActor`                                                | Decorators  |
| `AuthenticatedActor`, `AnyAuthenticatedActor`, `IAuthStrategy`, `IPolicyHandler`, `Policy`, `PolicyFunction`, `TenentifyModuleOptions` | Types       |
| `TenentifyConfigurationError`, `InvalidActorError`, `ActorNotFoundError`, `AuthorizationDeniedError`, `TenantContextUnavailableError`  | Errors      |
| `ROLES_KEY`, `PERMISSIONS_KEY`, `CHECK_POLICIES_KEY`, `ALLOW_ANONYMOUS_KEY`, `STRATEGY_REGISTRY`, `AUTH_OPTIONS`                       | Constants   |

## Security

Please report vulnerabilities privately as described in
[SECURITY.md](https://github.com/atharva-tribhuwane/nest-tenentify-workspace/blob/master/SECURITY.md).
Fixed issues are listed in the
[security audit](https://github.com/atharva-tribhuwane/nest-tenentify-workspace/blob/master/docs/security/SECURITY-AUDIT.md).

## License

MIT
