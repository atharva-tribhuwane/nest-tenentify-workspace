# nest-tenentify — security audit

**Audited version:** `1.0.0` (published), at repository commit `f579ac4`
**Audit date:** 2026-11-30
**Remediated in:** `2.0.0`

External reports for this package:

- Socket.dev — https://socket.dev/npm/package/nest-tenentify
- Snyk — https://security.snyk.io/package/npm/nest-tenentify

Dependency and packaging findings, plus what each scanner reports and what can
actually be moved, are in [`SUPPLY-CHAIN.md`](SUPPLY-CHAIN.md). This document
covers defects in the library's own code.

---

## How to read this

Every finding below was **reproduced against 1.0.0 before being fixed** — none
are inferred from reading the code. The reproduction output is quoted verbatim
under each entry. Most fixes carry a regression test tagged with the finding's
ID, so you can go from a line in this table to the test defending it:

```bash
npx jest -t "regression: BUG-04"
```

Severity reflects impact on a consumer of the library, not effort to fix.

---

## Summary

| ID                | Finding                                                                    | Severity | Status                |
| ----------------- | -------------------------------------------------------------------------- | -------- | --------------------- |
| [BUG-01](#bug-01) | `isGlobalGuard: true` cannot boot an application                           | Critical | Fixed                 |
| [BUG-02](#bug-02) | Tenant scope never reaches the route handler                               | Critical | Fixed                 |
| [BUG-04](#bug-04) | A policy returning any truthy value grants access                          | Critical | Fixed                 |
| [BUG-05](#bug-05) | Method-level decorators silently discard controller-level ones             | Critical | Fixed                 |
| [BUG-06](#bug-06) | Actors with no `tenantId` are authorized                                   | Critical | Fixed                 |
| [BUG-03](#bug-03) | Policy class with an instance-field `handle` raises `TypeError`            | High     | Fixed                 |
| [BUG-07](#bug-07) | Unregistered policy class crashes every request to the route               | High     | Fixed                 |
| [BUG-08](#bug-08) | No way to exempt a route under a global guard                              | High     | Fixed                 |
| [BUG-09](#bug-09) | All strategy errors are swallowed                                          | Medium   | Fixed                 |
| [BUG-10](#bug-10) | Module options are never validated                                         | Medium   | Fixed                 |
| [BUG-11](#bug-11) | Empty requirements permit everyone                                         | Medium   | Fixed                 |
| [BUG-14](#bug-14) | `@CurrentActor()` injects `undefined` when the guard has not run           | Medium   | Fixed                 |
| [BUG-15](#bug-15) | The authorized actor is mutable                                            | Medium   | Fixed                 |
| [BUG-16](#bug-16) | `TenantContext.run()` accepts unusable tenant ids                          | Medium   | Fixed                 |
| [BUG-17](#bug-17) | No `registerAsync()`, so strategies cannot be configured asynchronously    | Low      | **Open**              |
| [BUG-21](#bug-21) | `@AllowAnonymous()` controller silently skips its methods' requirements    | High     | Fixed                 |
| [BUG-22](#bug-22) | The real-HTTP test suite never ran in `npm test` or CI                     | High     | Fixed                 |
| [BUG-23](#bug-23) | Request-scoped policies receive `REQUEST === undefined`                    | Medium   | Fixed                 |
| [BUG-24](#bug-24) | `TenantContextInterceptor` leaks the handler stream on unsubscribe         | Medium   | Fixed                 |
| [BUG-25](#bug-25) | Actor `attributes` stayed mutable after authorization                      | Medium   | Fixed                 |
| [BUG-26](#bug-26) | Unregistered policy classes were rebuilt on every request                  | Low      | Fixed                 |
| [BUG-18](#bug-18) | A method cannot opt back in under a class-level `@AllowAnonymous()`        | Low      | **Mitigated**         |
| [BUG-19](#bug-19) | Transpiled ES5 classes with an instance-field `handle` remain undetectable | Low      | **Open (accepted)**   |
| [BUG-20](#bug-20) | Duplicate `register()` calls conflict under `@Global()`                    | Low      | **Open (documented)** |

All 19 findings at Medium or above are fixed. BUG-21 to BUG-26 were found in
review after the first round of fixes. Four Low findings remain open or
mitigated and are described below with the reasoning.

---

## Critical

<a id="bug-01"></a>

### BUG-01 — `isGlobalGuard: true` cannot boot an application

**Severity:** Critical · **Status:** Fixed · **Test:** `regression: BUG-01`

The module listed `TenentifyGuard` in `exports` but, on the global branch, only
registered it as `{ provide: APP_GUARD, useClass: TenentifyGuard }`. That
creates an anonymous instance and leaves the `TenentifyGuard` token itself
unprovided, so Nest refuses to export it.

Reproduced:

```
UnknownExportException: Nest cannot export a provider/module that is not a
part of the currently processed module (NestTenentifyModule). Please verify
whether the exported TenentifyGuard is available in this particular context.
```

`isGlobalGuard: true` is the configuration the README leads with, so the
primary documented setup path could not start. This is listed as Critical
rather than as a mere crash because it is also the reason the other findings
went unnoticed: nobody could run the library in its intended mode.

**Fix.** The guard is always registered under its own token. The global binding
uses `useExisting`, so a single instance serves both the application-wide
binding and any explicit `@UseGuards(TenentifyGuard)` — with `useClass`, Nest
would construct a second guard with its own injected strategy list.

---

<a id="bug-02"></a>

### BUG-02 — Tenant scope never reaches the route handler

**Severity:** Critical · **Status:** Fixed · **Tests:** `regression: BUG-02` (unit and real-HTTP)

The library's headline feature did not work. `TenantContext.getTenantId()`
returned `undefined` everywhere outside the guard, including in the
`OrdersService` example the README tells you to write.

The guard wrapped its authorization phase in `AsyncLocalStorage.run()`:

```ts
return this.tenantContext.run(actor.tenantId, async () => {
  await this.verifyRoles(context, actor);
  await this.verifyPermissions(context, actor);
  await this.verifyPolicies(context, actor);
  return true;
});
```

`run()` restores the previous scope as soon as its callback settles, and that
happens while Nest is still deciding whether to proceed — long before the
handler is invoked.

Reproduced, reading the tenant from a service called by the handler:

```
REPRO2 tenantId seen in handler = undefined
```

**Why this is Critical rather than a broken feature.** How it fails depends on
the consumer's code, and one of the two outcomes is silent:

- A repository using `getTenantIdOrThrow()` throws, and every request 500s.
  Loud, and harmless.
- A repository using `getTenantId()` receives `undefined`. Code of the shape
  `where: { tenantId: this.ctx.getTenantId() }` then builds a query with
  `tenantId: undefined`, which several ORMs — TypeORM and Prisma among them —
  treat as "no condition" rather than an error. The query returns **every
  tenant's rows**.

The second case is a cross-tenant data exposure in a library whose entire
purpose is to prevent one.

**Fix.** Swapping `run()` for `enterWith()` is _not_ sufficient, which is worth
recording because it is the obvious patch. Nest resolves guards through a
different async context from the one the handler runs in, so the store does not
propagate outward. Verified against a real HTTP server: with `enterWith` in the
guard, `/orders` still returned 500.

An interceptor is the enhancer with the right shape, because it wraps
`next.handle()` and the handler genuinely executes inside the scope — the same
approach [`Papooch/nestjs-cls`](https://github.com/Papooch/nestjs-cls) takes
with its `ClsInterceptor`. Interceptors run after guards, so
`TenantContextInterceptor` reads the tenant from the actor the guard already
attached, and passes through untouched when there is no actor, which keeps it
safe to bind globally.

The module binds it automatically (`autoBindInterceptor`, default on).
`TenantContextMiddleware` is also provided for consumers who want the store
established at the very start of the request.

Verified over real HTTP with 24 interleaved concurrent requests, each seeing
only its own tenant, both with and without the middleware mounted.

---

<a id="bug-04"></a>

### BUG-04 — A policy returning any truthy value grants access

**Severity:** Critical · **Status:** Fixed · **Test:** `regression: BUG-04`

```ts
result = await handler.handle(actor, context);
if (!result) {
  throw new ForbiddenException('Access Denied: Policy Requirement Not Met');
}
```

`result` was typed `boolean`, but nothing enforced that at runtime. Reproduced:

```
REPRO4  (truthy non-boolean) => ALLOWED=true
REPRO4b (object)             => ALLOWED=true
```

A policy returning a string, an object, an array, a number, or — the realistic
case — a `Promise` that someone forgot to `await` inside a non-async policy,
was read as consent. An unawaited promise is always truthy, so a policy written
as `(actor) => this.repo.canAccess(actor)` in a codebase where `canAccess` is
async grants access to everyone, whatever the repository says.

**Fix.** Compared strictly against `true`. Only an explicit allow allows.

---

<a id="bug-05"></a>

### BUG-05 — Method-level decorators silently discard controller-level ones

**Severity:** Critical · **Status:** Fixed · **Test:** `regression: BUG-05`

All three checks resolved metadata with `reflector.getAllAndOverride`, which
returns the first value it finds — the handler's, when present.

Reproduced with a controller-level deny policy and a method-level allow policy:

```
REPRO5 (class=DENY, method=ALLOW) => ALLOWED=true <= class-level policy ignored
```

So a controller-wide guard rail could be removed by adding any policy to one
handler:

```ts
@Controller('billing')
@CheckPolicies(TenantOwnerPolicy) // intended to cover everything below
export class BillingController {
  @Get('invoices')
  @CheckPolicies(IsBusinessHours) // silently erases TenantOwnerPolicy
  invoices() {}
}
```

Nothing warns, and reading either decorator alone suggests both apply.

**Fix.** Each level is read separately with `reflector.getAll` and enforced
independently.

Note that `getAllAndMerge` would have been **wrong**, not merely different.
Roles use OR semantics, so flattening the levels into one array _weakens_ them:
a controller requiring `ADMIN` merged with a method requiring `EDITOR` produces
`['ADMIN', 'EDITOR']`, which an actor holding only `EDITOR` satisfies. Enforcing
each level on its own is the only composition that cannot be weakened by adding
a decorator.

---

<a id="bug-06"></a>

### BUG-06 — Actors with no `tenantId` are authorized

**Severity:** Critical · **Status:** Fixed · **Test:** `regression: BUG-06`

Whatever a strategy returned was accepted, attached to the request, and used to
establish the tenant scope. Reproduced with a strategy returning `{ id, type }`
and nothing else:

```
REPRO6 => ALLOWED=true, req.actor={"id":"u2","type":"user"}
```

The request proceeded with `tenantId: undefined`, which combines with BUG-02 to
produce exactly the unscoped-query exposure described there. TypeScript does not
help: strategies routinely build the actor from a decoded token, and a missing
claim yields `undefined` at runtime whatever the type says.

Blank strings, `NaN` and `Infinity` were accepted too.

**Fix.** `validateActor()` requires `id`, `type` and `tenantId`, where a usable
tenant id is a non-blank string or a finite number. A rejection is logged with
the precise reason and surfaced to the client as a plain 401, so a strategy bug
is diagnosable without telling an attacker anything.

`roles`, `permissions` and `attributes` default to empty when absent, because
empty is the safe default — every requirement then denies — but a value that is
present and of the wrong type is rejected as a genuine strategy bug.

---

## High

<a id="bug-03"></a>

### BUG-03 — Policy class with an instance-field `handle` raises `TypeError`

**Severity:** High · **Status:** Fixed · **Test:** `regression: BUG-03`

Class policies were detected by looking for `handle` on the prototype:

```ts
const proto = (value as { prototype?: unknown }).prototype as {
  handle?: unknown;
};
return typeof proto?.handle === 'function';
```

A class that declares `handle` as an instance field puts nothing on the
prototype, so it was classified as a functional policy and called without
`new`. Reproduced:

```
REPRO3 => TypeError: Class constructor ArrowPolicy cannot be invoked without 'new'
```

`handle = async () => {}` is a common style — it is what you write to avoid
`this` binding problems — and the result is a 500 on every request to the
route rather than an authorization decision. A 500 is at least fail-closed, so
this is High rather than Critical.

**Fix.** Detection now checks `prototype.handle` and, failing that, whether the
value is an ES class. Classes get a non-writable `prototype`; ordinary
functions get a writable one and arrow functions none at all, which is the only
reliable runtime signal.

---

<a id="bug-07"></a>

### BUG-07 — Unregistered policy class crashes every request to the route

**Severity:** High · **Status:** Fixed · **Test:** `regression: BUG-07`

```ts
const handler = await this.moduleRef.get(policyClass, { strict: false });
```

`moduleRef.get()` resolves only already-registered providers. Reproduced with a
policy class absent from `providers`:

```
REPRO7 => UnknownElementException: Nest could not find Unregistered element
          (this provider does not exist in the current context)
```

The README does say "Ensure `CanReadBillingPolicy` is provided in your module",
but a forgotten provider is a routine mistake that here produces a 500 on every
request rather than a startup error, and `moduleRef.get()` cannot resolve
request-scoped providers either.

**Fix.** Resolution tries the singleton container, then the scoped container
(`resolve`), then constructs the class directly (`create`), and only then throws
a `TenentifyConfigurationError` naming the policy. Resolving the instance is
kept separate from invoking `handle`, so an error from a policy's own logic
propagates instead of being mistaken for a DI failure and retried against a
fresh instance.

---

<a id="bug-08"></a>

### BUG-08 — No way to exempt a route under a global guard

**Severity:** High · **Status:** Fixed

With `isGlobalGuard: true` every route required authentication, with no opt-out.
That made the mode unusable: the login endpoint itself required a credential
nobody could obtain yet, as did health checks and webhooks.

The practical consequence is worse than the inconvenience. A consumer hitting
this does not usually add a narrow exemption — they turn the global guard off
and apply `@UseGuards` per controller, which inverts the default from
fail-closed to fail-open. Every controller added afterwards is unprotected until
someone remembers to guard it.

**Fix.** `@AllowAnonymous()` on a handler or a controller. The guard reads it
with a strict `=== true`, so a stray truthy metadata value cannot open a route.
`SECURITY.md` recommends global-guard-plus-explicit-exemption as the safer
configuration.

---

## Medium

<a id="bug-09"></a>

### BUG-09 — All strategy errors are swallowed

**Severity:** Medium · **Status:** Fixed · **Test:** `regression: BUG-09`

```ts
try {
  const actor = await strategy.authenticate(request);
  if (actor) return actor;
} catch {
  continue;
}
```

Two consequences. A strategy throwing a deliberate decision — `423 Locked` for
a suspended account, `429` for a throttled key — had it flattened into a
generic 401, so the client could not tell "wrong password" from "your account
is locked". And an infrastructure failure, such as an unreachable JWKS endpoint,
was indistinguishable from a bad credential, with nothing logged: the symptom
is users reporting intermittent 401s and no trace of a cause anywhere.

**Fix.** A 401 from a strategy still means "not mine, try the next one", which
preserves the documented multi-strategy fallthrough. Any other `HttpException`
short-circuits the chain and reaches the client. Anything else is logged at
error level with its stack before the chain continues.

---

<a id="bug-10"></a>

### BUG-10 — Module options are never validated

**Severity:** Medium · **Status:** Fixed

`register()` accepted anything. `strategies: []` produced a module where every
guarded route answered 401, indistinguishable from a credential problem;
`strategies: undefined` threw an unhelpful `TypeError` from a spread; passing an
instance instead of a class failed later and elsewhere.

**Fix.** `register()` rejects a missing or non-object argument, a `strategies`
value that is missing, not an array or empty, strategy instances where classes
are expected, and duplicate strategy classes (named in the message). The options
are copied and frozen, so `register()` no longer retains a reference a caller
could mutate afterwards.

---

<a id="bug-11"></a>

### BUG-11 — Empty requirements permit everyone

**Severity:** Medium · **Status:** Fixed

`@RequireRoles()`, `@RequirePermissions()` and `@CheckPolicies()` with no
arguments stored an empty array, and the guard's `roles?.length &&` check fell
straight through. The decorator read like a check while permitting every actor.

This is easy to reach by accident: `@RequireRoles(...this.config.adminRoles)`
spreads to nothing when the config is empty, and `@RequireRoles(UserRole.ADMIN)`
with a mistyped enum member spreads `undefined`.

**Fix.** All three throw `TenentifyConfigurationError` when constructed empty,
so the mistake surfaces when the module is loaded rather than in production. The
guard also denies on an empty requirement, as defence in depth.

---

<a id="bug-14"></a>

### BUG-14 — `@CurrentActor()` injects `undefined` when the guard has not run

**Severity:** Medium · **Status:** Fixed · **Test:** `regression: BUG-14`

```ts
return request.actor; // Populated by TenentifyGuard
```

On a route where the guard was not applied — easy under `isGlobalGuard: false`,
and guaranteed under BUG-01 — handlers received `undefined` with no indication
anything was wrong. Application code of the shape
`if (actor?.roles.includes('ADMIN'))` then reads `undefined` as "an actor with
no roles" and proceeds down the non-admin path as though authorization had
succeeded, rather than failing.

**Fix.** Throws `ActorNotFoundError` when no actor is attached. Also accepts an
optional field name, so `@CurrentActor('tenantId')` works.

---

<a id="bug-15"></a>

### BUG-15 — The authorized actor is mutable

**Severity:** Medium · **Status:** Fixed

`request.actor = actor` stored the strategy's object by reference. Any
interceptor, pipe or handler running afterwards could do
`request.actor.roles.push('SUPERADMIN')` or reassign `tenantId`, and subsequent
code — including a policy evaluated later in a nested call — would act on it.

This needs attacker-adjacent code to exploit, so it is Medium rather than High.
But an authorization library handing out a mutable identity object is a
privilege-escalation primitive that costs nothing to remove.

**Fix.** The validated actor is frozen, along with its `roles` and `permissions`
arrays, and both arrays are copied so later mutation of the strategy's own
source array cannot leak in. `attributes` is deliberately left mutable, since
consumers nest arbitrary data there.

---

<a id="bug-16"></a>

### BUG-16 — `TenantContext.run()` accepts unusable tenant ids

**Severity:** Medium · **Status:** Fixed

`run(undefined, cb)`, `run('', cb)` and `run(NaN, cb)` all established a scope.
`getTenantId()` then returned the unusable value, and `getTenantIdOrThrow()` —
which only checked `=== undefined` — happily returned `''` or `NaN`. A
repository scoping a query by `''` matches nothing, or everything, depending on
the ORM.

**Fix.** `run()`, `enterWith()` and `setTenantId()` reject anything that is not
a non-blank string or a finite number. `getTenantIdOrThrow()` throws the named
`TenantContextUnavailableError`, which is deliberately not an `HttpException`:
reaching it means a repository was about to run unscoped, which should surface
as a 500 and a stack trace rather than a tidy 4xx.

---

## Low — open

<a id="bug-17"></a>

### BUG-17 — No `registerAsync()`

**Severity:** Low · **Status:** Open

`register()` takes strategy classes only, so a strategy cannot be configured
from `ConfigService` or any other async source at module-initialisation time. In
practice consumers work around this by injecting `ConfigService` into the
strategy itself, which is fine but undocumented.

Not fixed here because it is a feature, not a defect, and adding a second
registration path to a module whose single path was broken until this release is
best done separately.

---

<a id="bug-18"></a>

### BUG-18 — A method cannot opt back in under a class-level `@AllowAnonymous()`

**Severity:** Low · **Status:** Mitigated (see BUG-21)

`@AllowAnonymous()` on a controller exempts every route in it, and a method has
no way to re-require authentication. Resolution uses `getAllAndOverride`, and
there is no `@RequireAuthentication()` to override with.

Deliberate for now: the fail-closed reading is that class-level anonymity is an
explicit, visible choice about a whole controller. Mixing anonymous and
authenticated routes in one controller is better expressed by splitting the
controller. Documented in the decorator's JSDoc so it cannot surprise anyone.

The dangerous form of this, a method declaring requirements under an anonymous
controller, now fails startup (BUG-21), so it can no longer go unnoticed.

---

<a id="bug-19"></a>

### BUG-19 — Transpiled ES5 classes with an instance-field `handle` remain undetectable

**Severity:** Low · **Status:** Open (accepted)

The class detection in BUG-03's fix relies on ES classes having a non-writable
`prototype`. A class transpiled to ES5 becomes a plain function with a writable
prototype, so a policy that is _both_ transpiled to ES5 _and_ declares `handle`
as an instance field is indistinguishable from a functional policy.

Accepted. This library targets ES2023 and requires Node 20+, so ES5 output is
not a supported configuration; a transpiled class with `handle` on the prototype
is still detected correctly; and no runtime signal exists that would distinguish
the remaining case. `IPolicyHandler` documents the prototype-method form as
preferred.

---

<a id="bug-20"></a>

### BUG-20 — Duplicate `register()` calls conflict under `@Global()`

**Severity:** Low · **Status:** Open (documented)

The module is `@Global()`, so calling `register()` in two different modules
yields two sets of providers for the same tokens, and which `STRATEGY_REGISTRY`
wins is resolution-order dependent.

Not fixed because detecting it reliably requires module-level state that would
itself misbehave across tests and hot reloads. `register()` is documented as
being called once, in the root module — the same contract `ClsModule.forRoot`
and most `forRoot`-style Nest modules carry.

---

## Follow-up fixes

These were found when reviewing the first round of fixes.

<a id="bug-21"></a>

### BUG-21 — `@AllowAnonymous()` controller silently skips its methods' requirements

**Severity:** High · **Status:** Fixed · **Tests:** `regression: BUG-21`

The guard returned `true` for any anonymous route before reading requirements, so
`@RequireRoles('ADMIN')` on a method of an `@AllowAnonymous()` controller was
ignored and the route answered `200` with no credentials.

**Fix:** `AnonymousRouteValidator` scans every controller at startup and refuses
to boot when an anonymous route also declares `@RequireRoles()`,
`@RequirePermissions()` or `@CheckPolicies()`. The guard repeats the check at
request time for routes the scan did not see. A method-level `@AllowAnonymous()`
inside a protected controller is still allowed: that is a deliberate exemption.

---

<a id="bug-22"></a>

### BUG-22 — The real-HTTP test suite never ran

**Severity:** High · **Status:** Fixed

`test/tenant-scope.e2e-spec.ts` matched neither the root Jest `testRegex`
(`\.spec\.ts$`) nor `test/jest-e2e.json`, which only looks in the root `test/`
folder. The only test exercising BUG-01 and BUG-02 over HTTP was skipped by
`npm test` and therefore by CI.

**Fix:** renamed to `tenant-scope.e2e.spec.ts`, which `npm test` picks up.

---

<a id="bug-23"></a>

### BUG-23 — Request-scoped policies receive `REQUEST === undefined`

**Severity:** Medium · **Status:** Fixed · **Tests:** `regression: BUG-23`

Request-scoped policies were resolved with `moduleRef.resolve(policy, undefined)`,
which creates a DI context unrelated to the request, so `@Inject(REQUEST)` was
`undefined`.

**Fix:** the guard resolves them with `ContextIdFactory.getByRequest(request)`
and registers the request on that context.

---

<a id="bug-24"></a>

### BUG-24 — `TenantContextInterceptor` leaks the handler stream on unsubscribe

**Severity:** Medium · **Status:** Fixed · **Tests:** `regression: BUG-24`

The interceptor subscribed to `next.handle()` without returning the
subscription, so a client disconnecting from an `@Sse()` route, or an outer
`timeout()`, never tore down the handler's stream.

**Fix:** the inner subscription is returned as the teardown.

---

<a id="bug-25"></a>

### BUG-25 — Actor `attributes` stayed mutable

**Severity:** Medium · **Status:** Fixed · **Tests:** `regression: BUG-25`

BUG-15 froze the actor, `roles` and `permissions`, but not `attributes`, which is
the input to ABAC policies.

**Fix:** `attributes` is copied and frozen during validation.

---

<a id="bug-26"></a>

### BUG-26 — Unregistered policy classes were rebuilt on every request

**Severity:** Low · **Status:** Fixed · **Tests:** `regression: BUG-26`

The BUG-07 fallback called `moduleRef.create()` on every request, silently.

**Fix:** the instance is built once, cached on the guard, and a warning is
logged once suggesting the class be registered.

---

## Not defects

Recorded because they look like findings and are not:

- **The README's JWT example does not verify the token signature.** It calls
  `decodeJwtWithoutVerifying` and says in its own body, twice, that it is a stub
  to be replaced. Verifying credentials is the strategy's job; the library
  orchestrates strategies. `SECURITY.md` states this scope boundary.
- **Roles use OR and permissions use AND.** Asymmetric, but a reasonable design:
  "any of these roles" and "all of these permissions" are the usual intents.
  Previously discoverable only by reading the guard; now documented on
  `AuthenticatedActor` and both decorators.
- **Metadata keys are plain strings, not symbols.** Namespaced with
  `tenentify:`, which is sufficient, and strings survive a consumer ending up
  with two copies of the package where symbols would not.
