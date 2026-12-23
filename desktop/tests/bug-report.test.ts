import { it, expect } from 'vitest';
import { bugReport, reproductionScript } from '../src/lib/bug-report';
import { blankRequest } from '../src/types';
import type { Run } from '../src/types';
it('builds bounded redacted reproduction and excludes raw values', () => {
  const r = blankRequest();
  r.name = 'Example';
  r.url = 'https://u:password@example.com/path?q=PRIVATE';
  r.body = 'PRIVATE';
  r.headers = [{ key: 'X-Ordinary', value: 'PRIVATE', enabled: true, secret: false }];
  r.auth = { kind: 'bearer', username: '', secret: 'PRIVATE' };
  const run = {
    id: 'one',
    requestId: r.id,
    state: 'complete',
    status: 500,
    elapsedMs: 25,
    bytes: 100,
    events: [],
    body: 'PRIVATE',
    error: 'PRIVATE',
    headers: r.headers,
    tests: [{ target: 'PRIVATE', operator: 'equals', expected: 'PRIVATE', passed: false }],
  } as Run;
  const report = bugReport(r, run, 'Should succeed', 'Send once');
  expect(report).not.toContain('PRIVATE');
  expect(report).not.toContain('password');
  expect(report).toContain('Observed HTTP status: 500');
  expect(report).toContain('1. failed');
  expect(report).toContain('REENTER_REVIEWED_HEADER');
  expect(report).toContain('Should succeed');
  expect(() => bugReport(r, { ...run, requestId: 'other' }, '', '')).toThrow();
  expect(() => bugReport(r, { ...run, state: 'error' }, '', '')).toThrow();
  expect(() => bugReport(r, run, 'x'.repeat(4001), '')).toThrow();
});

it('runnable companion embeds only placeholders and fixed code', () => {
  const r = blankRequest();
  r.url = 'http://localhost/private?token=PRIVATE';
  r.body = 'PRIVATE';
  r.headers = [{ key: 'X-Test', value: 'PRIVATE', enabled: true, secret: false }];
  const run = {
    id: 'one',
    requestId: r.id,
    state: 'complete',
    status: 500,
    elapsedMs: 1,
    bytes: 1,
    events: [],
    tests: [],
  } as unknown as Run;
  const script = reproductionScript(r, run);
  expect(script).not.toContain('PRIVATE');
  expect(script).not.toContain('/private');
  expect(script).toContain('REPRO_HEADER_1');
  expect(script).toContain('REPRO_CONTENT_TYPE');
  expect(script).toContain('--send');
  r.useSessionCookies = true;
  expect(() => reproductionScript(r, run)).toThrow();
});

it('form companion preserves no private form values and refuses explicit framing/files', () => {
  const r = blankRequest();
  r.bodyMode = 'multipart';
  r.form = [{ key: 'private_field', value: 'PRIVATE_VALUE', enabled: true, secret: false }];
  const run = {
    id: 'one',
    requestId: r.id,
    state: 'complete',
    status: 200,
    events: [],
    tests: [],
  } as unknown as Run;
  const script = reproductionScript(r, run);
  expect(script).not.toContain('private_field');
  expect(script).not.toContain('PRIVATE_VALUE');
  expect(script).toContain('REPRO_FORM_FILE');
  expect(script).toContain('multipart');
  r.headers = [{ key: 'Content-Type', value: 'multipart/form-data', enabled: true, secret: false }];
  expect(() => reproductionScript(r, run)).toThrow('framing');
  r.headers = [];
  r.upload = { name: 'private', data: 'a', mime: 'text/plain' };
  expect(() => reproductionScript(r, run)).toThrow('files');
});
