import { it, expect } from 'vitest';
import { responsePolicies } from '../src/lib/security-policy';
import { pair } from '../src/types';
const h = (key: string, value: string) => ({ ...pair(), key, value });
it('checks cookie prefix/None syntax without returning values', () => {
  const r = responsePolicies([
    h('Set-Cookie', '__Host-s=PRIVATE;SameSite=None;Domain=example.invalid'),
    h('set-cookie', '__Secure-s=PRIVATE'),
  ]);
  expect(r.codes).toContain('COOKIE_NONE_WITHOUT_SECURE');
  expect(r.codes).toContain('COOKIE_HOST_PREFIX');
  expect(r.codes).toContain('COOKIE_SECURE_PREFIX');
  expect(JSON.stringify(r)).not.toContain('PRIVATE');
  expect(
    responsePolicies([h('Set-Cookie', '__Host-s=x;Path=/;Secure;SameSite=None')]).codes,
  ).toEqual([]);
});
it('HTML-only enforcing policy hints and bounds stay explicit', () => {
  expect(responsePolicies([h('Content-Type', 'application/json')]).codes).toEqual([]);
  const html = h('Content-Type', 'text/html; charset=UTF-8');
  expect(responsePolicies([html]).codes).toEqual([
    'HTML_CSP_ABSENT',
    'HTML_FRAME_RESTRICTION_UNOBSERVED',
  ]);
  expect(
    responsePolicies([
      html,
      h('Content-Security-Policy', "default-src 'self';frame-ancestors 'none'"),
    ]).codes,
  ).toEqual([]);
  expect(
    responsePolicies([html, h('Content-Security-Policy-Report-Only', "frame-ancestors 'none'")])
      .codes,
  ).toContain('HTML_FRAME_RESTRICTION_UNOBSERVED');
  expect(responsePolicies([html, h('X-Frame-Options', 'DENY')]).codes).not.toContain(
    'HTML_FRAME_RESTRICTION_UNOBSERVED',
  );
  expect(responsePolicies([h('X-Large', 'x'.repeat(65537))]).coverage.state).toBe('bounded');
  expect(
    responsePolicies(Array.from({ length: 2001 }, () => h('x', 'y'))).coverage.headersChecked,
  ).toBe(2000);
});
