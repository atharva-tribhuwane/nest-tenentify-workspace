import { CallHandler, ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import { TenantContext } from '../context/tenant-context.service';
import { TenantContextInterceptor } from './tenant-context.interceptor';

function httpContext(request: unknown, type = 'http'): ExecutionContext {
  return {
    getType: () => type,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('TenantContextInterceptor', () => {
  const tenantContext = new TenantContext();
  const interceptor = new TenantContextInterceptor(tenantContext);

  /** Reads the tenant from inside the handler, after a real async hop. */
  function handlerReadingTenant(sink: { value?: unknown }): CallHandler {
    return {
      handle: () => {
        sink.value = tenantContext.getTenantId();
        return of('ok');
      },
    };
  }

  // BUG-02: the tenant never reached anything downstream of the guard.
  it('runs the handler inside the tenant scope (regression: BUG-02)', async () => {
    const sink: { value?: unknown } = {};
    const result = await firstValueFrom(
      interceptor.intercept(
        httpContext({ actor: { tenantId: 'tenant_a' } }),
        handlerReadingTenant(sink),
      ),
    );
    expect(result).toBe('ok');
    expect(sink.value).toBe('tenant_a');
  });

  it('supports a numeric tenant id', async () => {
    const sink: { value?: unknown } = {};
    await firstValueFrom(
      interceptor.intercept(
        httpContext({ actor: { tenantId: 42 } }),
        handlerReadingTenant(sink),
      ),
    );
    expect(sink.value).toBe(42);
  });

  it('passes through when the request has no actor', async () => {
    const sink: { value?: unknown } = {};
    const result = await firstValueFrom(
      interceptor.intercept(httpContext({}), handlerReadingTenant(sink)),
    );
    expect(result).toBe('ok');
    expect(sink.value).toBeUndefined();
  });

  it('passes through when the actor carries an unusable tenant id', async () => {
    const sink: { value?: unknown } = {};
    await firstValueFrom(
      interceptor.intercept(
        httpContext({ actor: { tenantId: '  ' } }),
        handlerReadingTenant(sink),
      ),
    );
    expect(sink.value).toBeUndefined();
  });

  it('passes through for a non-HTTP context', async () => {
    const sink: { value?: unknown } = {};
    await firstValueFrom(
      interceptor.intercept(
        httpContext({ actor: { tenantId: 'x' } }, 'rpc'),
        handlerReadingTenant(sink),
      ),
    );
    expect(sink.value).toBeUndefined();
  });

  it('propagates an error thrown by the handler', async () => {
    const failing: CallHandler = {
      handle: () => {
        throw new Error('handler blew up');
      },
    };
    await expect(
      firstValueFrom(
        interceptor.intercept(
          httpContext({ actor: { tenantId: 'x' } }),
          failing,
        ),
      ),
    ).rejects.toThrow('handler blew up');
  });

  it('leaves no tenant in scope after the request completes', async () => {
    await firstValueFrom(
      interceptor.intercept(httpContext({ actor: { tenantId: 'tenant_a' } }), {
        handle: () => of('ok'),
      }),
    );
    expect(tenantContext.getTenantId()).toBeUndefined();
  });
});
