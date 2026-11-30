import { TenentifyConfigurationError } from '../common/exceptions/tenentify.exceptions';
import {
  AllowAnonymous,
  RequirePermissions,
  RequireRoles,
} from './auth.decorator';
import { CheckPolicies } from './policy.decorator';

describe('authorization decorators', () => {
  // An empty requirement reads like a check but permits everyone. Rejecting it
  // at startup is louder than any amount of documentation.
  it('rejects @RequireRoles() with no roles', () => {
    expect(() => RequireRoles()).toThrow(TenentifyConfigurationError);
  });

  it('rejects @RequirePermissions() with no permissions', () => {
    expect(() => RequirePermissions()).toThrow(TenentifyConfigurationError);
  });

  it('rejects @CheckPolicies() with no policies', () => {
    expect(() => CheckPolicies()).toThrow(TenentifyConfigurationError);
  });

  it('rejects a non-callable policy', () => {
    expect(() => CheckPolicies('not-a-policy' as never)).toThrow(
      TenentifyConfigurationError,
    );
  });

  it('accepts a non-empty requirement', () => {
    expect(() => RequireRoles('ADMIN')).not.toThrow();
    expect(() => RequirePermissions('reports:read')).not.toThrow();
    expect(() => CheckPolicies(() => true)).not.toThrow();
    expect(() => AllowAnonymous()).not.toThrow();
  });
});
