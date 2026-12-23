import { test, expect } from 'vitest';
import { reviewContent } from '../src/lib/security-content';
test('names exact, enabled only, Unicode byte and structural bounds', () => {
  expect(
    reviewContent('request', '{}', [{ key: 'api_key', value: 'private', enabled: false }]).codes,
  ).toEqual([]);
  expect(
    reviewContent('response', '{"passwordHint":"ordinary","tokenCount":3,"api_key":""}', []).codes,
  ).toEqual([]);
  expect(reviewContent('response', '🙂'.repeat(70000), []).state).toBe('limited');
  expect(
    reviewContent('response', JSON.stringify(Array.from({ length: 10001 }, () => 1)), []).state,
  ).toBe('limited');
  let deep: unknown = { password: 'private' };
  for (let i = 0; i < 35; i++) deep = { nested: deep };
  const r = reviewContent('request', JSON.stringify(deep), []);
  expect(r.state).toBe('limited');
  expect(r.codes).toEqual([]);
  expect(
    reviewContent(
      'request',
      '',
      Array.from({ length: 2001 }, () => ({ key: 'x', value: 'a', enabled: true })),
    ).state,
  ).toBe('limited');
});
