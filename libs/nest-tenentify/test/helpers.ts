import {
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Module,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NestTenentifyModule } from '../src/nest-tenentify.module';
import { TenentifyGuard } from '../src/modules/auth/guards/tenentify.guard';
import {
  AuthenticatedActor,
  IAuthStrategy,
} from '../src/interfaces/auth.interface';

export const VALID_ACTOR: AuthenticatedActor = {
  id: 'user_1',
  type: 'user',
  tenantId: 'tenant_1',
  roles: ['ADMIN'],
  permissions: ['reports:read'],
  attributes: {},
};

/** A strategy that returns whatever the test tells it to. */
export function strategyReturning(
  value: unknown | (() => unknown),
): IAuthStrategy {
  return {
    name: 'test',
    authenticate: async () =>
      (typeof value === 'function'
        ? (value as () => unknown)()
        : value) as never,
  };
}

export interface GuardRunOptions {
  /** Decorators to apply to the handler method. */
  methodDecorators?: MethodDecorator[];
  /** Decorators to apply to the controller class. */
  classDecorators?: ClassDecorator[];
  strategy?: IAuthStrategy;
  strategies?: IAuthStrategy[];
  providers?: unknown[];
  /** Calls `canActivate` this many times on the same guard; the last result wins. */
  repeat?: number;
}

export interface GuardRunResult {
  allowed: boolean | undefined;
  error: Error | undefined;
  request: Record<string, unknown>;
}

/**
 * Builds a real Nest container around the guard and invokes `canActivate`
 * against a synthetic ExecutionContext.
 */
export async function runGuard(
  options: GuardRunOptions = {},
): Promise<GuardRunResult> {
  const sources = options.strategies ?? [
    options.strategy ?? strategyReturning(VALID_ACTOR),
  ];

  const strategyClasses = sources.map((source) => {
    @Injectable()
    class TestStrategy implements IAuthStrategy {
      readonly name = source.name;
      authenticate(request: unknown) {
        return source.authenticate(request);
      }
    }
    return TestStrategy;
  });

  @Controller('t')
  class TestController {
    @Get()
    handler() {
      return 'ok';
    }
  }

  const descriptor = Object.getOwnPropertyDescriptor(
    TestController.prototype,
    'handler',
  )!;
  for (const decorate of options.methodDecorators ?? []) {
    decorate(TestController.prototype, 'handler', descriptor);
  }
  for (const decorate of options.classDecorators ?? []) {
    decorate(TestController);
  }

  @Module({
    imports: [
      NestTenentifyModule.register({
        strategies: strategyClasses,
        isGlobalGuard: false,
      }),
    ],
    controllers: [TestController],

    providers: (options.providers ?? []) as any,
  })
  class TestModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [TestModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();

  const guard = app.get(TenentifyGuard);
  const request: Record<string, unknown> = { headers: {} };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => TestController.prototype.handler,
    getClass: () => TestController,
    getType: () => 'http',
  } as unknown as ExecutionContext;

  let allowed: boolean | undefined;
  let error: Error | undefined;
  for (let call = 0; call < (options.repeat ?? 1); call++) {
    try {
      allowed = await guard.canActivate(context);
      error = undefined;
    } catch (caught) {
      error = caught as Error;
    }
  }

  await app.close();

  return { allowed, error, request };
}
