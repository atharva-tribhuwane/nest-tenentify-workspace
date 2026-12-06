# nest-tenentify workspace

Source repository for [`nest-tenentify`](libs/nest-tenentify/README.md), an
authentication, authorization and tenant-isolation toolkit for multi-tenant
NestJS applications.

- **Using the library?** Read the [library documentation](libs/nest-tenentify/README.md).
- **Working on it?** Read on.

## Repository layout

```
nest-tenentify-workspace/
├── libs/nest-tenentify/            the published package
│   ├── src/
│   │   ├── common/                 errors and helpers (actor validation, policy detection)
│   │   ├── constants/              DI tokens and metadata keys
│   │   ├── decorators/             public decorators
│   │   ├── interfaces/             public types
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   │   ├── guards/         TenentifyGuard
│   │   │   │   └── validators/     startup checks on decorated routes
│   │   │   └── tenant/
│   │   │       ├── context/        TenantContext (AsyncLocalStorage)
│   │   │       ├── interceptors/   runs handlers inside the tenant scope
│   │   │       └── middleware/     optional per-request store
│   │   ├── index.ts                public API
│   │   └── nest-tenentify.module.ts
│   ├── test/                       test harness and real-HTTP suites
│   └── package.json                published manifest
├── src/, test/                     demo application
├── scripts/pack-nest-tenentify.mjs prepares and checks the package before publishing
├── docs/security/                  security audit and supply-chain report
└── .github/                        CI, security scans, release and review workflows
```

## Development

Requires Node.js 20.11 or later.

```bash
npm install
```

| Command                                                     | What it does                                                             |
| ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| `npm test`                                                  | All unit and real-HTTP tests (library and demo app)                      |
| `npm run test:cov`                                          | Tests with coverage                                                      |
| `npm run lint`                                              | ESLint with auto-fix                                                     |
| `npm run format`                                            | Prettier                                                                 |
| `npx tsc -p libs/nest-tenentify/tsconfig.lib.json --noEmit` | Type-check the library                                                   |
| `npm run build:nest-tenentify`                              | Compile the library to `dist/libs/nest-tenentify`                        |
| `npm run pack:nest-tenentify`                               | Copy the manifest, README and licence into `dist` and check its contents |
| `npm run start:dev`                                         | Run the demo application in watch mode                                   |

Unit tests sit next to the code they cover as `*.spec.ts`. Tests that need a
running server live in `libs/nest-tenentify/test/` and are named
`*.e2e.spec.ts`, so `npm test` runs them too.

Run one area or one regression test:

```bash
npx jest libs/nest-tenentify/src/modules/auth
npx jest -t "regression: BUG-21"
```

## Releasing

Releases are published by the [Publish workflow](.github/workflows/publish.yml)
when a GitHub release is published. It lints, type-checks and tests, builds and
packs the library, checks that the release tag matches the package version, and
publishes with npm provenance.

1. Bump `version` in `libs/nest-tenentify/package.json`.
2. Merge to `master`.
3. Publish a GitHub release tagged `v<version>`.

The workflow needs an `NPM_TOKEN` secret and an `npm-publish` environment.
Running it manually performs a dry run unless you untick the option.

## Continuous integration

| Workflow                 | Runs on                  | Purpose                                                                                      |
| ------------------------ | ------------------------ | -------------------------------------------------------------------------------------------- |
| `ci.yml`                 | pushes and pull requests | Lint, format, type-check and test on Node 20.11, 22 and 24; build and smoke-test the package |
| `security.yml`           | pushes, PRs, weekly      | CodeQL, dependency review, `npm audit`, OSSF Scorecard                                       |
| `publish.yml`            | releases, manual         | Publish to npm                                                                               |
| `claude.yml`             | `@claude` mentions       | Claude Code on issues and pull requests                                                      |
| `claude-code-review.yml` | PRs from this repository | Automated review of code changes                                                             |

The Claude workflows need an `ANTHROPIC_API_KEY` secret.

## Security

Report vulnerabilities privately through the
[Security tab](https://github.com/atharva-tribhuwane/nest-tenentify-workspace/security/advisories),
not in a public issue. See [SECURITY.md](SECURITY.md) for supported versions.

- [Security audit](docs/security/SECURITY-AUDIT.md): every finding, its status
  and the tests that guard it.
- [Supply-chain report](docs/security/SUPPLY-CHAIN.md): scanner results and
  release integrity.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
