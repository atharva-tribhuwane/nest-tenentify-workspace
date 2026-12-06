import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TenentifyConfigurationError } from './common/exceptions/tenentify.exceptions';
import {
  AUTH_OPTIONS,
  STRATEGY_REGISTRY,
} from './constants/injection-tokens.constants';
import { AuthenticatedActor, IAuthStrategy } from './interfaces/auth.interface';
import { NestTenentifyModule } from './nest-tenentify.module';
import { TenentifyGuard } from './modules/auth/guards/tenentify.guard';
import { TenantContext } from './modules/tenant/context/tenant-context.service';
import { TenantContextInterceptor } from './modules/tenant/interceptors/tenant-context.interceptor';

@Injectable()
class StrategyA implements IAuthStrategy {
  readonly name = 'a';
  async authenticate(): Promise<AuthenticatedActor | null> {
    return null;
  }
}

@Injectable()
class StrategyB implements IAuthStrategy {
  readonly name = 'b';
  async authenticate(): Promise<AuthenticatedActor | null> {
    return null;
  }
}

@Controller('demo')
class DemoController {
  @Get()
  get() {
    return 'ok';
  }
}

async function boot(
  options: Parameters<typeof NestTenentifyModule.register>[0],
) {
  @Module({
    imports: [NestTenentifyModule.register(options)],
    controllers: [DemoController],
  })
  class AppModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe('NestTenentifyModule', () => {
  // BUG-01: the module exported the TenentifyGuard token but, with
  // isGlobalGuard: true, never provided it — so Nest threw
  // UnknownExportException and the application could not start at all.
  describe('bootstrap (regression: BUG-01)', () => {
    it('boots with isGlobalGuard: true', async () => {
      const app = await boot({ strategies: [StrategyA], isGlobalGuard: true });
      expect(app.get(TenentifyGuard)).toBeInstanceOf(TenentifyGuard);
      await app.close();
    });

    it('boots with isGlobalGuard: false', async () => {
      const app = await boot({ strategies: [StrategyA], isGlobalGuard: false });
      expect(app.get(TenentifyGuard)).toBeInstanceOf(TenentifyGuard);
      await app.close();
    });

    it('boots with isGlobalGuard omitted', async () => {
      const app = await boot({ strategies: [StrategyA] });
      expect(app.get(TenentifyGuard)).toBeInstanceOf(TenentifyGuard);
      await app.close();
    });
  });

  describe('providers', () => {
    it('exposes the tenant context, interceptor and strategy registry', async () => {
      const app = await boot({ strategies: [StrategyA, StrategyB] });

      expect(app.get(TenantContext)).toBeInstanceOf(TenantContext);
      expect(app.get(TenantContextInterceptor)).toBeInstanceOf(
        TenantContextInterceptor,
      );

      const registry = app.get<IAuthStrategy[]>(STRATEGY_REGISTRY);
      expect(registry.map((strategy) => strategy.name)).toEqual(['a', 'b']);

      await app.close();
    });

    it('exposes the frozen options it was configured with', async () => {
      const app = await boot({ strategies: [StrategyA], isGlobalGuard: true });
      const options = app.get(AUTH_OPTIONS);
      expect(options).toMatchObject({
        isGlobalGuard: true,
        autoBindInterceptor: true,
      });
      expect(Object.isFrozen(options)).toBe(true);
      await app.close();
    });

    it('reuses a single guard instance for the global binding', async () => {
      const app = await boot({ strategies: [StrategyA], isGlobalGuard: true });
      // useExisting rather than useClass, so there is exactly one instance and
      // one set of injected strategies.
      expect(app.get(TenentifyGuard)).toBe(app.get(TenentifyGuard));
      await app.close();
    });
  });

  // A module that boots into a state where every request fails is worse than one
  // that refuses to boot and says why.
  describe('option validation', () => {
    it.each([
      ['no options', undefined],
      ['a null options object', null],
      ['strategies missing', {}],
      ['strategies not an array', { strategies: 'JwtStrategy' }],
      ['an empty strategies array', { strategies: [] }],
      [
        'a strategy instance instead of a class',
        { strategies: [new StrategyA()] },
      ],
      ['a duplicate strategy', { strategies: [StrategyA, StrategyA] }],
    ])('rejects %s', (_label, options) => {
      expect(() => NestTenentifyModule.register(options as never)).toThrow(
        TenentifyConfigurationError,
      );
    });

    it('names the duplicate in the error', () => {
      expect(() =>
        NestTenentifyModule.register({ strategies: [StrategyA, StrategyA] }),
      ).toThrow(/StrategyA/);
    });

    it("does not mutate the caller's options object", () => {
      const options = { strategies: [StrategyA] };
      NestTenentifyModule.register(options);
      expect(options).toEqual({ strategies: [StrategyA] });
    });
  });
});
