import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { isUsableTenantId } from '../../../common/utils/actor.utils';
import { AnyAuthenticatedActor } from '../../../interfaces/auth.interface';
import { TenantContext } from '../context/tenant-context.service';

/**
 * Carries the tenant scope established by `TenentifyGuard` into the route
 * handler and everything it calls.
 *
 * This interceptor is what makes `TenantContext` usable from a service, and the
 * module binds it for you. It exists because a guard fundamentally cannot do
 * the job on its own:
 *
 * - `AsyncLocalStorage.run()` inside `canActivate` restores the previous scope
 *   the moment its callback settles, which is before Nest invokes the handler.
 * - `enterWith()` inside `canActivate` does not reach the handler either, since
 *   Nest resolves guards through a separate async context from the one the
 *   handler runs in.
 *
 * An interceptor has the shape the problem needs: it wraps `next.handle()`, so
 * the handler genuinely executes inside the scope. Interceptors also run after
 * guards, which is why this reads the tenant from the actor the guard already
 * attached to the request rather than authenticating again.
 */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  constructor(private readonly tenantContext: TenantContext) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const request = context
      .switchToHttp()
      .getRequest<{ actor?: AnyAuthenticatedActor } | undefined>();

    const tenantId = request?.actor?.tenantId;

    // No actor means the route is anonymous or unguarded. Passing through keeps
    // this interceptor safe to bind globally.
    if (!isUsableTenantId(tenantId)) return next.handle();

    return new Observable((subscriber) => {
      this.tenantContext.run(tenantId, () => {
        next.handle().subscribe({
          next: (value) => subscriber.next(value),
          error: (error) => subscriber.error(error),
          complete: () => subscriber.complete(),
        });
      });
    });
  }
}
