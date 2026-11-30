import { CustomDecorator, SetMetadata } from '@nestjs/common';
import { CHECK_POLICIES_KEY } from '../constants/metadata.constants';
import { Policy } from '../interfaces/policy.interface';
import { TenentifyConfigurationError } from '../common/exceptions/tenentify.exceptions';

/**
 * Requires that **every** listed policy return `true`.
 *
 * Policies may be functions or DI classes implementing `IPolicyHandler`.
 *
 * Controller-level and method-level policies are both evaluated. A method
 * adding its own policies does not discard the ones its controller declared.
 */
export const CheckPolicies = (...policies: Policy[]): CustomDecorator => {
  if (policies.length === 0) {
    throw new TenentifyConfigurationError(
      '@CheckPolicies() was called with no arguments. An empty policy list would ' +
        'silently permit every actor, so it is rejected at startup.',
    );
  }

  const invalid = policies.filter((policy) => typeof policy !== 'function');
  if (invalid.length > 0) {
    throw new TenentifyConfigurationError(
      '@CheckPolicies() accepts policy classes or functions; received ' +
        `${invalid.map((policy) => typeof policy).join(', ')}.`,
    );
  }

  return SetMetadata(CHECK_POLICIES_KEY, policies);
};
