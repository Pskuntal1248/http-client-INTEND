import { test, expect } from 'vitest';
import { passiveSecurity } from '../src/lib/passive-security';
import { blankRequest, type Run } from '../src/types';
test('passive request findings omit secret values', () => {
  const r = blankRequest();
  r.url = 'http://example.test/x?token=do-not-disclose';
  r.headers = [{ key: 'Authorization', value: 'hidden-value', enabled: true, secret: false }];
  const x = passiveSecurity(r);
  expect(x.findings.map((f) => f.code)).toContain('QUERY_SECRET_NAME');
  expect(JSON.stringify(x)).not.toContain('do-not-disclose');
  expect(JSON.stringify(x)).not.toContain('hidden-value');
});
test('completed response cookie/cors checks omit values', () => {
  const r = blankRequest();
  r.url = 'https://example.test';
  const run = {
    id: 'run',
    requestId: r.id,
    state: 'complete',
    headers: [
      { key: 'Set-Cookie', value: 'session=never-disclose', enabled: true, secret: false },
      { key: 'Access-Control-Allow-Origin', value: '*', enabled: true, secret: false },
      { key: 'Access-Control-Allow-Credentials', value: 'true', enabled: true, secret: false },
    ],
  } as Run;
  const report = passiveSecurity(r, run);
  expect(report.findings.map((f) => f.code)).toEqual(
    expect.arrayContaining([
      'COOKIE_SECURE',
      'COOKIE_HTTPONLY',
      'COOKIE_SAMESITE',
      'CORS_WILDCARD_CREDENTIALS',
      'HSTS_ABSENT',
    ]),
  );
  expect(JSON.stringify(report)).not.toContain('never-disclose');
  expect(passiveSecurity(r, { ...run, state: 'running' }).responseChecked).toBe(false);
});
test('bounded content checks retain no values or private names and reject stale responses', () => {
  const r = blankRequest();
  r.body = JSON.stringify({
    api_key: 'UNIQUE_PRIVATE_VALUE',
    profile: { ssn: 'UNIQUE_PRIVATE_VALUE' },
    private_field_name: '-----BEGIN PRIVATE KEY-----',
  });
  const run = {
    id: 'r',
    requestId: r.id,
    state: 'complete',
    headers: [],
    body: JSON.stringify({ refresh_token: 'UNIQUE_RESPONSE_VALUE', cvv: '123' }),
  } as unknown as Run;
  const report = passiveSecurity(r, run);
  expect(report.findings.map((f) => f.code)).toEqual(
    expect.arrayContaining([
      'REQUEST_CREDENTIAL_FIELD',
      'REQUEST_SENSITIVE_FIELD',
      'REQUEST_PRIVATE_KEY_MARKER',
      'RESPONSE_CREDENTIAL_FIELD',
      'RESPONSE_SENSITIVE_FIELD',
    ]),
  );
  for (const value of [
    'UNIQUE_PRIVATE_VALUE',
    'UNIQUE_RESPONSE_VALUE',
    'private_field_name',
    'refresh_token',
    'api_key',
  ])
    expect(JSON.stringify(report)).not.toContain(value);
  const stale = passiveSecurity(r, { ...run, requestId: 'other' });
  expect(stale.responseChecked).toBe(false);
  expect(stale.runId).toBe(null);
  expect(stale.contentCoverage).toHaveLength(1);
});
test('auth risk and bounded response shapes are qualified', () => {
  const r = blankRequest();
  r.body = 'eyJabcdefgh.abcdefgh.abcdefgh AKIAABCDEFGHIJKLMNOP';
  const report = passiveSecurity(r);
  expect(report.findings.map((f) => f.code)).toEqual(
    expect.arrayContaining(['REQUEST_JWT_SHAPE', 'REQUEST_ACCESS_KEY_SHAPE']),
  );
  expect(JSON.stringify(report)).not.toContain('eyJabcdefgh');
  r.body = 'x'.repeat(262145);
  expect(passiveSecurity(r).contentCoverage[0].state).toBe('limited');
  r.body = '{"broken":';
  expect(passiveSecurity(r).contentCoverage[0].state).toBe('limited');
  r.body = 'ordinary text';
  expect(passiveSecurity(r).contentCoverage[0].state).toBe('checked');
  expect(passiveSecurity(r).contentCoverage[0].jsonChecked).toBe(false);
});
test('configuration risks do not validate actual authentication', () => {
  const r = blankRequest();
  r.auth.kind = 'basic';
  expect(passiveSecurity(r).findings.map((f) => f.code)).toContain('AUTH_CLEARTEXT');
  r.url = 'https://example.test';
  expect(passiveSecurity(r).findings.map((f) => f.code)).not.toContain('AUTH_CLEARTEXT');
  r.auth.kind = 'jwt';
  r.auth.claims = '{}';
  expect(passiveSecurity(r).findings.map((f) => f.code)).toContain('JWT_NO_EXP_CONFIG');
  r.auth.claims = '{"exp":1}';
  expect(passiveSecurity(r).findings.map((f) => f.code)).not.toContain('JWT_NO_EXP_CONFIG');
});
test('HSTS passive syntax is bound to matching completion and qualified HTTP/IP configuration', () => {
  const r = blankRequest();
  r.url = 'http://127.0.0.1';
  const run = {
    id: 'r',
    requestId: r.id,
    state: 'complete',
    headers: [
      {
        key: 'Strict-Transport-Security',
        value: 'max-age=0;private-extension=PRIVATE_HSTS',
        enabled: true,
        secret: false,
      },
    ],
    body: '{}',
  } as unknown as Run;
  const codes = (x: ReturnType<typeof passiveSecurity>) => x.findings.map((f) => f.code);
  expect(codes(passiveSecurity(r, run))).toEqual(
    expect.arrayContaining([
      'HSTS_DISABLE_DIRECTIVE',
      'HSTS_EXTENSION_UNCHECKED',
      'HSTS_CLEARTEXT_IGNORED',
      'HSTS_IP_HOST',
    ]),
  );
  expect(JSON.stringify(passiveSecurity(r, run))).not.toContain('PRIVATE_HSTS');
  expect(codes(passiveSecurity(r, { ...run, state: 'running' }))).not.toContain(
    'HSTS_DISABLE_DIRECTIVE',
  );
  expect(codes(passiveSecurity(r, { ...run, requestId: 'other' }))).not.toContain(
    'HSTS_DISABLE_DIRECTIVE',
  );
  r.url = 'https://example.test';
  expect(codes(passiveSecurity(r, run))).not.toContain('HSTS_CLEARTEXT_IGNORED');
  expect(codes(passiveSecurity(r, run))).not.toContain('HSTS_IP_HOST');
});
