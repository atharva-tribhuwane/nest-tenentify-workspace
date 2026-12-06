# nest-tenentify — supply chain and scanner report

**Assessed version:** `1.0.0` (published 6 May 2026)
**Assessment date:** 2026-11-30
**Remediated in:** `2.0.0`

| Scanner    | Report                                              |
| ---------- | --------------------------------------------------- |
| Socket.dev | https://socket.dev/npm/package/nest-tenentify       |
| Snyk       | https://security.snyk.io/package/npm/nest-tenentify |
| npm        | https://www.npmjs.com/package/nest-tenentify        |

Code-level defects are in [`SECURITY-AUDIT.md`](SECURITY-AUDIT.md). This
document covers the published artifact, its dependencies, and what each scanner
reports.

---

## The headline, stated plainly

**A 100/100 Snyk score is not reachable for this package, and no code change can
make it so.** The score that matters — Security — is already clean. The points
being lost are popularity and activity metrics that are not defects:

| Snyk category | 1.0.0                        | What drives it                                       | Can this PR move it?     |
| ------------- | ---------------------------- | ---------------------------------------------------- | ------------------------ |
| Security      | **No known security issues** | Known CVEs in the package and its deps               | Already clean            |
| Popularity    | **Limited**                  | 0 weekly downloads, 0 GitHub stars                   | **No**                   |
| Maintenance   | **Inactive**                 | Commit frequency, release cadence, last commit       | **Partly**               |
| Community     | **Limited**                  | CONTRIBUTING, Code of Conduct, contributors, funding | **Partly**               |
| **Overall**   | **50/100**                   |                                                      | **Realistically ~65–75** |

Snyk's own wording for 1.0.0:

> "No commits over the last 6 months" · "Last Commit: Unknown" ·
> "The npm package nest-tenentify receives a total of 0 downloads a week. As
> such, we scored nest-tenentify popularity level to be Limited." ·
> "Contributing.md: No. Code of Conduct: No."

A package with zero downloads cannot score as popular. Anyone promising 100/100
is either changing a different number or not reading the breakdown. What _is_
fixable is listed below, and the single highest-leverage item is not a score
tweak: **1.0.0 carries five Critical authorization defects, and the only way any
of this reaches a user is a 2.0.0 release.**

### Scores only move on publish

Every fix here is in the repository. Socket and Snyk assess **published
tarballs**. Until `2.0.0` is published from the release workflow, both reports
will keep describing 1.0.0. That publish needs the maintainer's npm account.

---

## Socket.dev

**The live Socket report could not be retrieved during this assessment.**
`socket.dev` is behind a Cloudflare interstitial that returns 403 to automated
requests, and the API endpoints sit behind the same challenge. Rather than
guess at a score, the table below separates what was **verified directly from
the published tarball** from what is **inferred** from Socket's published alert
taxonomy.

Verified by downloading and unpacking `nest-tenentify-1.0.0.tgz`:

| Property                                  | 1.0.0                        | Assessment                                                    |
| ----------------------------------------- | ---------------------------- | ------------------------------------------------------------- |
| Install scripts                           | None                         | Clean — this is Socket's highest-weighted supply-chain signal |
| Runtime dependencies                      | None                         | Clean, and unusually good                                     |
| Shell/network/filesystem access           | None                         | Clean                                                         |
| Obfuscated or minified code               | None                         | Clean                                                         |
| Secrets or credentials in the tarball     | None                         | Clean                                                         |
| Files published                           | 39, 30.5 kB unpacked         | Reasonable; nothing extraneous                                |
| npm registry signature                    | Present                      | Clean                                                         |
| **Provenance attestation**                | **Absent**                   | **Issue — fixed**                                             |
| **`repository` field**                    | **Absent**                   | **Issue — fixed**                                             |
| `homepage`, `bugs`, `keywords`, `engines` | Absent                       | Issue — fixed                                                 |
| **Source maps**                           | **All dangling**             | **Issue — fixed**                                             |
| Dead code shipped                         | `nest-tenentify.service.js`  | Issue — fixed                                                 |
| License                                   | MIT, file present in tarball | Clean                                                         |

Inferred alerts, from Socket's documented checks and the facts above — treat as
likely rather than confirmed:

- `unpopularPackage` / low download count — **not fixable**, same as Snyk
- `newAuthor` or new-package heuristics — resolves with time, not code
- missing `repository` metadata — fixed
- no provenance — fixed

**The tarball itself is genuinely clean.** No install scripts, no runtime
dependencies, no obfuscation, no secrets — that already puts it ahead of most
packages its size. Socket's remaining deductions are metadata and popularity,
and the metadata half is now addressed.

> **Please paste the live Socket page** (or run `socket npm info nest-tenentify`
> with a token) so the inferred rows above can be replaced with its actual
> alerts. Everything marked "fixed" is fixed regardless; the inference only
> affects the completeness of this list.

---

## Snyk

**Direct vulnerabilities in the published package: none.**

> "No direct vulnerabilities have been found for this package in Snyk's
> vulnerability database."

Both published versions, 0.0.1 and 1.0.0, report 0 Critical / 0 High / 0 Medium
/ 0 Low. This is the expected result for a package with no runtime
dependencies, and it stays true in 2.0.0 — a CI check now asserts the
dependency list is still empty, because the property is easy to lose by adding
one import and is the reason consumers inherit nothing transitively.

Worth being clear about what this does and does not mean: **"no known
vulnerabilities" is not "no vulnerabilities".** Snyk reports CVEs in a
dependency graph. It does not evaluate whether a guard's policy check fails
open. 1.0.0 scored a clean Security rating while containing five Critical
authorization defects, every one of them reproduced in
[`SECURITY-AUDIT.md`](SECURITY-AUDIT.md). The clean scanner result was accurate
and nearly meaningless.

### Why Snyk reported the repository as unknown

Snyk showed "GitHub Stars 0, Forks 0, Contributors 0, Last Commit: Unknown"
despite an active repository existing. The cause is the missing `repository`
field in the published manifest: with no link, Snyk had no repository to read,
and scored Maintenance and Community from nothing.

Adding `repository`, `homepage` and `bugs` is therefore worth more than it
looks — it is what lets the scanner see the repository at all. Expect
Maintenance and Community to re-evaluate on the next publish.

---

## Dependency vulnerabilities in this repository

`npm audit` on the workspace reports **30 vulnerabilities (2 critical, 8 high,
19 moderate, 1 low)**. Notable ones include `handlebars` (critical, template
injection), `browserslist`, `fast-uri`, `form-data`, `qs`, `proxy-addr`,
`body-parser`, `brace-expansion` and `glob`.

**None of these reach a consumer of the package.** Every one is a
`devDependency` of the workspace — the `@nestjs/cli` toolchain, Jest, ESLint —
or belongs to the demo application's `@nestjs/platform-express`. The published
package declares no `dependencies` at all; `@nestjs/common`, `@nestjs/core`,
`reflect-metadata` and `rxjs` are `peerDependencies`, resolved from the
consumer's own tree against their own versions.

That is why the CI `npm audit` step runs twice and treats the two trees
differently:

- `npm audit --omit=dev --audit-level=high` **fails the build**. This is what a
  consumer installs.
- `npm audit --audit-level=moderate` across the full tree **reports without
  failing**. It cannot reach a consumer, but it is the build and release
  pipeline, so a compromise there would reach the registry.

**Status: open, deliberately.** These are not fixed in this branch. Most need
`npm audit fix --force` with major upgrades across the Nest CLI and Jest
toolchains, which would mix a dependency-churn diff into a security-fix branch
and make the authorization changes harder to review. Dependabot is configured
to raise them weekly, grouped by toolchain family.

---

## What changed in 2.0.0

| Finding                                | Status          | What was done                                                                                                                                                                                                                                                                               |
| -------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No provenance attestation              | Fixed           | `npm publish --provenance` in a release workflow with `id-token: write` (kept out of `publishConfig` so a local publish does not fail). Ties the tarball to the exact commit, workflow and run; verifiable with `npm audit signatures`. Only works when publishing from CI.                 |
| `repository` field missing             | Fixed           | Set, with `directory: libs/nest-tenentify`. Lets Snyk and Socket resolve the repository at all.                                                                                                                                                                                             |
| `homepage`, `bugs` missing             | Fixed           | Both set.                                                                                                                                                                                                                                                                                   |
| `keywords` missing                     | Fixed           | 15 keywords, which also makes the package findable on npm.                                                                                                                                                                                                                                  |
| `engines` missing                      | Fixed           | `node >= 20.11.0`, matching the `AsyncLocalStorage` behaviour relied on.                                                                                                                                                                                                                    |
| All source maps dangling               | Fixed           | Maps recorded `sources: ["../../../../../../libs/..."]` — a path outside the tarball, so no debugger could resolve them. `inlineSources` now embeds the TypeScript, making each map self-contained.                                                                                         |
| Dead code published                    | Fixed           | `NestTenentifyService`, an empty `@Injectable()` never exported from the barrel, was compiled into every tarball. Removed.                                                                                                                                                                  |
| Repo/registry version drift            | Fixed           | The manifest read 0.0.1 while 1.0.0 was published. Now 2.0.0 in both.                                                                                                                                                                                                                       |
| No publish-time safety checks          | Fixed           | `pack-nest-tenentify.mjs` refuses to pack when the build output contains TypeScript sources, specs, `.env` files, credential material or build config, when `main`/`types` point at missing files, or when the README or LICENSE is absent. npm does not allow unpublishing after 72 hours. |
| No CI                                  | Fixed           | Lint, format, typecheck and test on Node 20.11 / 22 / 24, plus a build-and-pack job that asserts the built entry point exports all ten public symbols.                                                                                                                                      |
| No security scanning                   | Fixed           | CodeQL (`security-extended`), dependency review, OSSF Scorecard, split `npm audit`, weekly schedule.                                                                                                                                                                                        |
| Unpinned GitHub Actions                | Fixed           | Every action pinned to a commit SHA with the tag in a comment; Dependabot keeps the pins current. A tag is mutable, so pinning to one means a compromised upstream tag runs with the workflow's permissions.                                                                                |
| No `SECURITY.md`                       | Fixed           | Private reporting, supported versions, and an explicit definition of what counts as a vulnerability here.                                                                                                                                                                                   |
| No `CONTRIBUTING.md` / Code of Conduct | Fixed           | Both added. Directly addresses Snyk's "Contributing.md: No. Code of Conduct: No."                                                                                                                                                                                                           |
| Dev-dependency CVEs                    | **Open**        | Cannot reach consumers. Left to Dependabot rather than mixed into this branch.                                                                                                                                                                                                              |
| 0 weekly downloads, 0 stars            | **Not fixable** | Not a defect.                                                                                                                                                                                                                                                                               |

---

## Expected scores after a 2.0.0 publish

Honest projections, not targets:

**Snyk: 50 → roughly 65–75.** Security stays clean. Maintenance should improve
once the `repository` link lets Snyk see recent commits and a fresh release.
Community should improve from the CONTRIBUTING and Code of Conduct files.
Popularity will not move while weekly downloads are 0, and it is a large slice
of the score. 100/100 would require real adoption.

**Socket: likely a modest improvement.** The tarball was already clean on every
heavily-weighted supply-chain signal. Provenance is the meaningful addition.
Remaining deductions will be popularity-based.

**What actually reduces risk**, as distinct from what moves a number: the five
Critical authorization defects in [`SECURITY-AUDIT.md`](SECURITY-AUDIT.md) are
fixed. 1.0.0 scored "no known security issues" on both scanners while shipping
an authorization bypass and a cross-tenant exposure path. That gap between the
score and the reality is the thing worth remembering about this exercise.

---

## Verifying a published release

```bash
# Provenance and registry signatures
npm audit signatures

# What is actually in the tarball
npm pack nest-tenentify@2.0.0 && tar -tzf nest-tenentify-2.0.0.tgz

# Confirm no runtime dependencies
npm view nest-tenentify@2.0.0 dependencies
```
