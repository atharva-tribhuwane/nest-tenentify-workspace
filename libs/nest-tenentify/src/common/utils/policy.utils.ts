import { Type } from '@nestjs/common';
import { IPolicyHandler, Policy } from '../../interfaces/policy.interface';

/**
 * True for an ES class, false for a plain or arrow function.
 *
 * Class declarations get a non-writable `prototype`; ordinary functions get a
 * writable one, and arrow functions get none at all. That difference is the
 * only reliable runtime signal, and it is what lets us recognize a policy class
 * whose `handle` is an instance property rather than a prototype method.
 */
function isEsClass(value: (...args: never[]) => unknown): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(value, 'prototype');
  return descriptor !== undefined && descriptor.writable === false;
}

/**
 * Distinguishes a class policy handler from a functional policy.
 *
 * Checking only `prototype.handle` (as earlier versions did) misclassified a
 * class that assigns `handle = () => ...` as an instance field: the guard then
 * called the constructor without `new`, which throws a `TypeError` and turns an
 * authorization decision into a 500.
 */
export function isPolicyHandlerClass(
  value: Policy,
): value is Type<IPolicyHandler> {
  if (typeof value !== 'function') return false;

  const prototype = (value as unknown as { prototype?: { handle?: unknown } })
    .prototype;
  if (prototype && typeof prototype.handle === 'function') return true;

  return isEsClass(value as (...args: never[]) => unknown);
}
