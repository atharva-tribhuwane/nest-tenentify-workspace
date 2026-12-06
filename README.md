<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## nest-tenentify library

This repo contains the `nest-tenentify` library under `libs/nest-tenentify/`.

- **Library docs**: see `libs/nest-tenentify/README.md`

### Minimal JWT strategy (copy/paste)

> **This example does not verify the token signature.** `decodeJwtWithoutVerifying`
> is a stub. Replace it with real verification (`jose`, `@nestjs/jwt`) before
> this goes anywhere near production — the library orchestrates strategies, it
> does not validate credentials for you.

Create a strategy in your app (example: `src/auth/jwt.strategy.ts`).

```ts
import { Injectable } from '@nestjs/common';
import { AuthenticatedActor, IAuthStrategy } from 'nest-tenentify';

@Injectable()
export class JwtAuthStrategy implements IAuthStrategy {
  readonly name = 'jwt';

  async authenticate(request: unknown): Promise<AuthenticatedActor | null> {
    const req = request as { headers?: Record<string, string | undefined> };
    const auth = req.headers?.authorization;
    if (!auth?.startsWith('Bearer ')) return null;

    const token = auth.slice('Bearer '.length).trim();
    if (!token) return null;

    // TODO: verify token using your preferred library (e.g. jose / @nestjs/jwt)
    // Example minimal "decoded" payload shape:
    const payload = decodeJwtWithoutVerifying(token) as {
      sub: string;
      tenantId: string;
      roles?: string[];
      permissions?: string[];
    };

    return {
      id: payload.sub,
      type: 'user',
      tenantId: payload.tenantId,
      roles: payload.roles ?? [],
      permissions: payload.permissions ?? [],
      attributes: {},
    };
  }
}

function decodeJwtWithoutVerifying(_token: string): unknown {
  // Intentionally left as a stub for copy/paste.
  // Replace this with proper signature verification.
  return { sub: 'user_1', tenantId: 'tenant_1' };
}
```

Then register the module:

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

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

## Repository layout

```
nest-tenentify-workspace/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   ├── workflows/
│   │   ├── ci.yml                      lint, typecheck, test, build, pack
│   │   ├── security.yml                CodeQL, dependency review, audit, Scorecard
│   │   ├── publish.yml                 npm publish with provenance
│   │   ├── claude.yml                  @claude on issues and pull requests
│   │   └── claude-code-review.yml      automatic review of library changes
│   └── dependabot.yml
├── docs/
│   └── security/
│       ├── SECURITY-AUDIT.md           findings register: what is fixed, what is not
│       └── SUPPLY-CHAIN.md             scanner reports and what can actually be moved
├── libs/
│   └── nest-tenentify/                 the published package
│       ├── src/
│       │   ├── common/
│       │   │   ├── exceptions/         typed errors consumers can catch
│       │   │   └── utils/              actor validation, policy-shape detection
│       │   ├── constants/              DI tokens and Reflector metadata keys
│       │   ├── decorators/             the public decorator surface
│       │   ├── interfaces/             the source of truth for types
│       │   ├── modules/
│       │   │   ├── auth/guards/        TenentifyGuard
│       │   │   └── tenant/
│       │   │       ├── context/        AsyncLocalStorage-backed TenantContext
│       │   │       ├── interceptors/   carries the scope into the handler
│       │   │       └── middleware/     optional per-request store
│       │   ├── index.ts                the entire public API
│       │   └── nest-tenentify.module.ts
│       ├── test/                       shared harness and real-HTTP suites
│       ├── package.json                the published manifest
│       └── README.md                   the published docs
├── scripts/
│   └── pack-nest-tenentify.mjs         assembles and verifies the tarball
├── src/                                demo application
└── test/                               demo application e2e
```

Unit tests sit beside the file they cover as `*.spec.ts`. Anything needing a
running server lives in `libs/nest-tenentify/test/`.

## Security

- [Security audit](docs/security/SECURITY-AUDIT.md) — 20 findings against 1.0.0,
  each reproduced before being fixed, with regression tests tagged by finding id
- [Supply chain report](docs/security/SUPPLY-CHAIN.md) — Socket.dev and Snyk
  results, and an honest account of which numbers can be moved
- [Security policy](SECURITY.md) — how to report a vulnerability privately

Report vulnerabilities through the
[Security tab](https://github.com/atharva-tribhuwane/nest-tenentify-workspace/security/advisories),
not a public issue.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Participation is covered by the
[Code of Conduct](CODE_OF_CONDUCT.md).
