# Contributing to nest-tenentify

Thanks for being here. This is a small library with a large blast radius — it
decides who may read whose data — so the bar for changes is mostly about
evidence rather than ceremony.

## Getting set up

```bash
git clone https://github.com/atharva-tribhuwane/nest-tenentify-workspace.git
cd nest-tenentify-workspace
npm ci
npm test
```

Node 20.11 or newer, which is the `engines` floor for the published package.

## Layout

```
libs/nest-tenentify/
├── src/
│   ├── common/
│   │   ├── exceptions/     typed errors consumers can catch
│   │   └── utils/          actor validation, policy-shape detection
│   ├── constants/          DI tokens and Reflector metadata keys
│   ├── decorators/         the public decorator surface
│   ├── interfaces/         the source of truth for types
│   ├── modules/
│   │   ├── auth/guards/    TenentifyGuard
│   │   └── tenant/
│   │       ├── context/    AsyncLocalStorage-backed TenantContext
│   │       ├── interceptors/
│   │       └── middleware/
│   ├── index.ts            the entire public API
│   └── nest-tenentify.module.ts
└── test/                   shared harness and real-HTTP suites
```

Unit tests sit next to the file they cover as `*.spec.ts`. Anything that needs a
running server goes in `libs/nest-tenentify/test/`.

## Before you open a pull request

```bash
npm run lint                  # eslint --fix
npm run format                # prettier --write
npm test
npm run build:nest-tenentify
npm run pack:nest-tenentify   # also runs the publish-safety checks
```

CI runs all of this on Node 20.11, 22 and 24.

## What reviewers will look for

This is an auth library, so a few things are not negotiable:

**Checks fail closed.** A check denies unless it explicitly succeeds. Compare
policy results against `true`; do not rely on truthiness. If metadata is
missing, malformed or ambiguous, deny and say why.

**`tenantId` is a boundary, not a field.** Code that lets it be undefined,
defaults it, or makes it optional is a cross-tenant exposure bug. The guard
rejects an actor without a usable tenant id, and that should stay true.

**Controller-level requirements still apply.** Method-level decorators add to
what the controller declared; they never replace it. Please don't reintroduce
`getAllAndOverride` for roles, permissions or policies — see the comment in
`verifyRoles` for why merging is wrong here too.

**No runtime dependencies.** The published package has none, which is why
consumers inherit nothing transitively from it. If you genuinely need something,
make it a `peerDependency` and explain the trade-off.

**Behaviour changes come with tests.** If your change affects the tenant scope,
write the test against the real-HTTP suite. Unit-level mocks of Nest's enhancer
chain have reported passes for propagation that was actually broken, and
failures for propagation that worked — that is exactly how the original
`AsyncLocalStorage` bug survived.

## Tests

```bash
npm test                      # everything
npm test -- --coverage
npx jest libs/nest-tenentify/src/modules/auth   # one area
npx jest -t "regression: BUG-04"                # one regression
```

Regression tests are tagged with the identifier from
[`docs/security/SECURITY-AUDIT.md`](docs/security/SECURITY-AUDIT.md), so a test
name points at the write-up explaining what it is defending against. If you fix
a security defect, add an entry there and tag the test the same way.

## Commits

Conventional Commits, because the breaking-change markers matter for a library
people pin:

```
fix(guard): deny when a policy returns a truthy non-boolean
feat(decorators): add @AllowAnonymous
docs(readme): document the tenant interceptor
```

Mark anything that changes an authorization outcome with `!` and a
`BREAKING CHANGE:` footer, even when the type signature is unchanged. Someone
upgrading needs to know their policies are now evaluated more strictly.

## Reporting bugs

Ordinary bugs: open an issue with a reproduction.

Security defects: **do not open a public issue.** Follow
[`SECURITY.md`](SECURITY.md).

## Code of conduct

Participation is covered by [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
