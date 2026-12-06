import {
  Controller,
  Get,
  Injectable,
  MiddlewareConsumer,
  Module,
  NestModule,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { NestTenentifyModule } from '../src/nest-tenentify.module';
import { TenantContext } from '../src/modules/tenant/context/tenant-context.service';
import { TenantContextMiddleware } from '../src/modules/tenant/middleware/tenant-context.middleware';
import {
  AuthenticatedActor,
  IAuthStrategy,
} from '../src/interfaces/auth.interface';
import { CurrentActor } from '../src/decorators/current-actor.decorator';
import { AllowAnonymous } from '../src/decorators/auth.decorator';

/** Reads the tenant from the header, the way a real JWT strategy would read a claim. */
@Injectable()
class HeaderStrategy implements IAuthStrategy {
  readonly name = 'header';
  async authenticate(req: unknown): Promise<AuthenticatedActor | null> {
    const headers = (req as { headers?: Record<string, string> }).headers ?? {};
    const tenantId = headers['x-tenant-id'];
    if (!tenantId) return null;
    return {
      id: 'user_1',
      type: 'user',
      tenantId,
      roles: ['ADMIN'],
      permissions: [],
      attributes: {},
    };
  }
}

/** Stands in for a repository that must never run an unscoped query. */
@Injectable()
class OrdersRepository {
  constructor(private readonly tenantContext: TenantContext) {}
  findAll() {
    return { scopedTo: this.tenantContext.getTenantIdOrThrow() };
  }
}

@Controller('orders')
class OrdersController {
  constructor(private readonly repository: OrdersRepository) {}

  @Get()
  list() {
    return this.repository.findAll();
  }

  @Get('actor')
  whoami(@CurrentActor('tenantId') tenantId: string) {
    return { tenantId };
  }

  @Get('public')
  @AllowAnonymous()
  health() {
    return { ok: true };
  }
}

function buildApp(withMiddleware: boolean) {
  @Module({
    imports: [
      NestTenentifyModule.register({
        strategies: [HeaderStrategy],
        isGlobalGuard: true,
      }),
    ],
    controllers: [OrdersController],
    providers: [OrdersRepository],
  })
  class WithoutMiddleware {}

  @Module({
    imports: [
      NestTenentifyModule.register({
        strategies: [HeaderStrategy],
        isGlobalGuard: true,
      }),
    ],
    controllers: [OrdersController],
    providers: [OrdersRepository],
  })
  class WithMiddleware implements NestModule {
    configure(consumer: MiddlewareConsumer) {
      consumer.apply(TenantContextMiddleware).forRoutes('*path');
    }
  }

  return withMiddleware ? WithMiddleware : WithoutMiddleware;
}

// BUG-22: this suite was named *.e2e-spec.ts, which no Jest config matched,
// so it never ran in `npm test` or CI.
describe.each([
  ['with TenantContextMiddleware', true],
  ['without TenantContextMiddleware', false],
])('tenant scope over real HTTP (%s)', (_label, withMiddleware) => {
  let app: Awaited<ReturnType<typeof createApp>>;

  async function createApp() {
    const moduleRef = await Test.createTestingModule({
      imports: [buildApp(withMiddleware)],
    }).compile();
    const created = moduleRef.createNestApplication();
    // A real listening socket, so the concurrency check exercises genuinely
    // interleaved requests rather than supertest's per-call ephemeral servers.
    await created.listen(0);
    return created;
  }

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  // BUG-02: the guard used AsyncLocalStorage.run(), whose scope ended before the
  // handler ran, so getTenantIdOrThrow() threw on every request.
  it('makes the tenant available to a repository called from the handler', async () => {
    await request(app.getHttpServer())
      .get('/orders')
      .set('x-tenant-id', 'tenant_a')
      .expect(200)
      .expect({ scopedTo: 'tenant_a' });
  });

  it('keeps concurrent requests isolated from each other', async () => {
    const tenants = Array.from({ length: 24 }, (_, index) => `t${index}`);
    const base = await app.getUrl();
    const responses = await Promise.all(
      tenants.map((tenantId) =>
        request(base).get('/orders').set('x-tenant-id', tenantId),
      ),
    );
    expect(responses.map((response) => response.body.scopedTo)).toEqual(
      tenants,
    );
  });

  it('exposes the actor through @CurrentActor()', async () => {
    await request(app.getHttpServer())
      .get('/orders/actor')
      .set('x-tenant-id', 'tenant_b')
      .expect(200)
      .expect({ tenantId: 'tenant_b' });
  });

  it('rejects an unauthenticated request to a guarded route', async () => {
    await request(app.getHttpServer()).get('/orders').expect(401);
  });

  // Without @AllowAnonymous() a global guard leaves no way to serve a login or
  // health route, which made isGlobalGuard unusable in practice.
  it('serves an @AllowAnonymous() route without credentials', async () => {
    await request(app.getHttpServer())
      .get('/orders/public')
      .expect(200)
      .expect({ ok: true });
  });
});
