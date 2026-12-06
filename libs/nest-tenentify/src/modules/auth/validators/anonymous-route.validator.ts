import { Injectable, OnModuleInit, Type } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { TenentifyConfigurationError } from '../../../common/exceptions/tenentify.exceptions';
import {
  findIgnoredRequirements,
  ignoredRequirementsMessage,
} from '../../../common/utils/anonymous.utils';

/**
 * Fails startup when an `@AllowAnonymous()` route also declares requirements,
 * so the mistake shows up at boot rather than on the first request.
 */
@Injectable()
export class AnonymousRouteValidator implements OnModuleInit {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly reflector: Reflector,
  ) {}

  onModuleInit(): void {
    const problems: string[] = [];

    for (const wrapper of this.discovery.getControllers()) {
      const controller = wrapper.metatype as Type<unknown> | undefined;
      if (!controller?.prototype) continue;

      const prototype = controller.prototype as Record<string, unknown>;
      for (const name of this.scanner.getAllMethodNames(prototype)) {
        const handler = prototype[name] as (...args: unknown[]) => unknown;
        const ignored = findIgnoredRequirements(
          this.reflector,
          handler,
          controller,
        );
        if (ignored.length > 0) {
          problems.push(ignoredRequirementsMessage(controller, name, ignored));
        }
      }
    }

    if (problems.length > 0) {
      throw new TenentifyConfigurationError(problems.join('\n'));
    }
  }
}
