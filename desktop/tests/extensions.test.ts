import { it, expect } from 'vitest';
import { validateExtensions, portable, emptyWorkspace } from '../src/types';
const packs = () => [
  {
    id: 'custom',
    name: 'Custom',
    tags: [{ name: 'nonce', kind: 'uuid' }],
    authHeaders: [{ name: 'X-Custom', value: 'Token {{authSecret}}' }],
  },
];
it('accepts bounded packs and omits them from portable export', () => {
  expect(() => validateExtensions(packs())).not.toThrow();
  expect(portable({ ...emptyWorkspace, extensions: packs() }).extensions).toBeUndefined();
});
it('rejects executable/plugin permissions, malformed tags, reserved headers and literal auth credentials', () => {
  for (const mutate of [
    (p: any) => (p[0].script = 'fetch()'),
    (p: any) => (p[0].tags[0].kind = 'javascript'),
    (p: any) => (p[0].tags[0].input = 'literal'),
    (p: any) => (p[0].authHeaders[0].name = 'Host'),
    (p: any) => (p[0].authHeaders[0].value = 'private literal'),
    (p: any) => (p[0].authHeaders[0].value = '{{authSecret}}\r\nInjected: x'),
    (p: any) => p.push({ ...p[0] }),
  ]) {
    const p = packs();
    mutate(p);
    expect(() => validateExtensions(p)).toThrow();
  }
});
