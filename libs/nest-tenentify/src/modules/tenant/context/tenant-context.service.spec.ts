import { TenantContextUnavailableError } from '../../../common/exceptions/tenentify.exceptions';
import { TenantContext } from './tenant-context.service';

describe('TenantContext', () => {
  const context = new TenantContext();

  describe('run()', () => {
    it('exposes the tenant inside the callback', () => {
      const seen = context.run('t1', () => context.getTenantId());
      expect(seen).toBe('t1');
    });

    it('keeps the tenant across async hops inside the callback', async () => {
      const seen = await context.run('t1', async () => {
        await new Promise((resolve) => setImmediate(resolve));
        return context.getTenantId();
      });
      expect(seen).toBe('t1');
    });

    it('restores the previous scope afterwards', async () => {
      await context.run('outer', async () => {
        await context.run('inner', async () => {
          expect(context.getTenantId()).toBe('inner');
        });
        expect(context.getTenantId()).toBe('outer');
      });
      expect(context.getTenantId()).toBeUndefined();
    });

    it('keeps interleaved callbacks isolated', async () => {
      const observed = await Promise.all(
        ['a', 'b', 'c', 'd'].map((tenantId) =>
          context.run(tenantId, async () => {
            await new Promise((resolve) => setTimeout(resolve, 5));
            return context.getTenantId();
          }),
        ),
      );
      expect(observed).toEqual(['a', 'b', 'c', 'd']);
    });

    it.each([
      ['undefined', undefined],
      ['null', null],
      ['an empty string', ''],
      ['a blank string', '   '],
      ['NaN', Number.NaN],
      ['Infinity', Number.POSITIVE_INFINITY],
      ['an object', {}],
    ])('rejects %s as a tenant id', (_label, value) => {
      expect(() => context.run(value as never, () => undefined)).toThrow(
        TypeError,
      );
    });

    it('accepts a numeric tenant id', () => {
      expect(context.run(0, () => context.getTenantId())).toBe(0);
    });
  });

  describe('getTenantIdOrThrow()', () => {
    it('returns the tenant in scope', () => {
      expect(context.run('t1', () => context.getTenantIdOrThrow())).toBe('t1');
    });

    // A repository that silently queries every tenant's rows is worse than one
    // that crashes, so this must throw rather than return undefined.
    it('throws outside any scope', () => {
      expect(() => context.getTenantIdOrThrow()).toThrow(
        TenantContextUnavailableError,
      );
    });
  });

  describe('hasTenant()', () => {
    it('reports whether a tenant is in scope', () => {
      expect(context.hasTenant()).toBe(false);
      expect(context.run('t1', () => context.hasTenant())).toBe(true);
    });
  });

  describe('runIsolated() and setTenantId()', () => {
    it('writes into the surrounding store', () => {
      const seen = context.runIsolated(() => {
        expect(context.getTenantId()).toBeUndefined();
        context.setTenantId('t9');
        return context.getTenantId();
      });
      expect(seen).toBe('t9');
    });

    it('rejects an unusable tenant id', () => {
      context.runIsolated(() => {
        expect(() => context.setTenantId('')).toThrow(TypeError);
      });
    });
  });

  describe('exit()', () => {
    it('runs the callback with no tenant in scope', () => {
      const seen = context.run('t1', () =>
        context.exit(() => context.getTenantId()),
      );
      expect(seen).toBeUndefined();
    });
  });

  it('shares one scope across separate instances', () => {
    const other = new TenantContext();
    expect(context.run('shared', () => other.getTenantId())).toBe('shared');
  });
});
