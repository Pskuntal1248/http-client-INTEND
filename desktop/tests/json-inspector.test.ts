import { it, expect } from 'vitest';
import { inspectJson, jsonAt, jsonChildren, jsonSummary, pointer } from '../src/lib/json-inspector';
it('navigates own JSON keys including slash/tilde/empty/prototype-like data', () => {
  const root = inspectJson('{"a/b":{"~x":[{"":"value"}]},"__proto__":"data"}');
  expect(jsonAt(root, ['a/b', '~x', 0, ''])).toBe('value');
  expect(pointer(['a/b', '~x', 0, ''])).toBe('/a~1b/~0x/0/');
  expect(jsonAt(root, ['__proto__'])).toBe('data');
  expect(() => jsonAt(root, ['constructor'])).toThrow();
});
it('bounds child rendering and rejects non-JSON/oversized input', () => {
  expect(jsonChildren(Array.from({ length: 3500 }, (_, i) => i))).toHaveLength(200);
  expect(jsonChildren([1, 2, 3], 2)).toEqual([{ key: 2, value: 3 }]);
  expect(jsonSummary('x'.repeat(500)).length).toBeLessThan(250);
  expect(() => inspectJson('x'.repeat(2 * 1024 * 1024 + 1))).toThrow();
  expect(() => inspectJson('<script>alert(1)</script>')).toThrow();
});
