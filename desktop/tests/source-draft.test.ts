import { test, expect } from 'vitest';
import { sourceRequestDraft, reviewedSourceDraft } from '../src/lib/source-draft';
const r = { method: 'GET', path: '/users', line: 2, function: 'users' };
test('literal source draft has explicit base and no effect', () => {
  const d = sourceRequestDraft(r, 'http://localhost:4320/api');
  expect(d.url).toBe('http://localhost:4320/api/users');
  expect(d.auth.kind).toBe('none');
  expect(d.notes).toContain('No request was run');
  expect(reviewedSourceDraft(JSON.stringify(d)).url).toBe(d.url);
});
test('refuses ambiguous/dangerous route and base shapes', () => {
  for (const path of [
    '//evil.test',
    '/users/{id}',
    '/x/<id>',
    '/x?q=1',
    '/x#fragment',
    '/x\\y',
    '/wild/*',
  ])
    expect(() => sourceRequestDraft({ ...r, path }, 'http://localhost')).toThrow();
  for (const base of [
    'file:///tmp',
    'http://a:b@localhost',
    'https://host?token=x',
    'https://host#x',
  ])
    expect(() => sourceRequestDraft(r, base)).toThrow();
});
