# Security policy

`nest-tenentify` decides who is allowed to read whose data. A defect in it is a
data-exposure defect in every application that depends on it, so security
reports get priority over everything else in the backlog.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 2.x     | Yes       |
| 1.0.x   | No        |
| 0.0.x   | No        |

1.0.0 contains known authorization-bypass defects that are fixed in 2.0.0. It
is not patched; please upgrade. See [`docs/security/SECURITY-AUDIT.md`](docs/security/SECURITY-AUDIT.md)
for what those defects were and how to tell whether you were affected.

## Reporting a vulnerability

**Do not open a public issue for a security report.**

Use GitHub's private vulnerability reporting:

1. Go to the [Security tab](https://github.com/atharva-tribhuwane/nest-tenentify-workspace/security/advisories)
2. Choose **Report a vulnerability**

That creates a private advisory only the maintainers can see, and it is the
fastest route to a fix and a CVE if one is warranted.

### What to include

A report is actionable when it answers these:

- the version you tested
- the decorators and module options in play (`isGlobalGuard`, which of
  `@RequireRoles` / `@RequirePermissions` / `@CheckPolicies` are applied, and at
  which level)
- what your strategy's `authenticate()` returns
- the request that gets through, and what it should have got instead

A minimal failing test against this repository is the ideal report. The test
suite's existing harness (`libs/nest-tenentify/test/helpers.ts`) is usually
enough to express one in a few lines.

### What to expect

- acknowledgement within 72 hours
- an assessment, with a severity and a plan, within 7 days
- a fix released as soon as it is ready and verified, with credit in the
  advisory unless you would rather stay anonymous

Please give us a chance to ship a fix before publishing details.

## What counts as a vulnerability here

In scope, and treated as high severity by default:

- **Authorization bypass.** Any route reachable by an actor that a declared
  `@RequireRoles`, `@RequirePermissions` or `@CheckPolicies` should have stopped.
- **Tenant isolation failure.** Any path where `TenantContext` reports one
  tenant's id during another tenant's request, or reports `undefined` where a
  repository would then run unscoped.
- **Privilege escalation through the actor.** Any way application code or
  another enhancer can change the actor's roles, permissions or tenant after the
  guard has authorized it.
- **Fail-open behaviour.** Any input, metadata shape or thrown error that causes
  a check to be skipped rather than denied.

Out of scope:

- A consumer's own strategy not verifying a token signature. The library
  orchestrates strategies; verifying credentials is the strategy's job, and the
  README's JWT example is explicitly a stub that says so.
- Vulnerabilities in this repository's dev dependencies. They are real and we
  track them, but the published package has no runtime dependencies, so they
  cannot reach a consumer. Report them as ordinary issues.
- A missing `@AllowAnonymous()` making a route require authentication. That is
  the intended fail-closed direction.

## Hardening notes for consumers

- Prefer `isGlobalGuard: true` and exempt routes explicitly with
  `@AllowAnonymous()`. Opt-in protection means a new controller is unprotected
  until someone remembers to guard it.
- Use `getTenantIdOrThrow()` rather than `getTenantId()` in repositories. It
  turns a missing scope into a crash instead of a query across every tenant.
- Keep `autoBindInterceptor` on unless you bind `TenantContextInterceptor`
  yourself. Without it the tenant scope does not reach your handlers.
- Verify provenance on install: `npm audit signatures`.
