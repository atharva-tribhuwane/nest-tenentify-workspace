import { IPolicyHandler } from '../../interfaces/policy.interface';
import { isPolicyHandlerClass } from './policy.utils';

describe('isPolicyHandlerClass', () => {
  it('recognizes a class with handle on the prototype', () => {
    class PrototypePolicy implements IPolicyHandler {
      handle() {
        return true;
      }
    }
    expect(isPolicyHandlerClass(PrototypePolicy)).toBe(true);
  });

  // BUG-03: this shape was misread as a functional policy, so the guard called
  // the constructor without `new` and raised a TypeError instead of deciding.
  it('recognizes a class whose handle is an instance field (regression: BUG-03)', () => {
    class FieldPolicy implements IPolicyHandler {
      handle = () => true;
    }
    expect(isPolicyHandlerClass(FieldPolicy)).toBe(true);
  });

  it('recognizes a subclass that inherits handle', () => {
    class BasePolicy implements IPolicyHandler {
      handle() {
        return true;
      }
    }
    class DerivedPolicy extends BasePolicy {}
    expect(isPolicyHandlerClass(DerivedPolicy)).toBe(true);
  });

  it('recognizes a class with no handle at all, so the guard can report it', () => {
    class Empty {}
    expect(isPolicyHandlerClass(Empty as never)).toBe(true);
  });

  it.each([
    ['an arrow function', () => true],
    [
      'a function expression',
      function named() {
        return true;
      },
    ],
    ['an async arrow function', async () => true],
  ])('treats %s as a functional policy', (_label, value) => {
    expect(isPolicyHandlerClass(value as never)).toBe(false);
  });

  it.each([
    ['a string', 'policy'],
    ['null', null],
    ['undefined', undefined],
    ['an object', {}],
  ])('treats %s as not a class', (_label, value) => {
    expect(isPolicyHandlerClass(value as never)).toBe(false);
  });
});
