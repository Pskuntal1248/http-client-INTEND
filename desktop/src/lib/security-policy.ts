import { hstsSyntax } from './security-hsts';
import type { Pair } from '../types';
/** Header-name/value syntax hints, not browser policy emulation. Values never returned. */
export function responsePolicies(headers: Pair[]) {
  const codes = new Set<string>();
  let bytes = 0,
    checked = 0;
  const rows: Pair[] = [];
  let bounded = false;
  for (const h of headers) {
    const size = new TextEncoder().encode(h.key + h.value).length;
    if (checked >= 2000 || size > 65536 || bytes + size > 262144) {
      bounded = true;
      continue;
    }
    bytes += size;
    checked++;
    rows.push(h);
  }
  const get = (name: string) =>
    rows.filter((h) => h.key.toLowerCase() === name).map((h) => h.value);
  for (const cookie of get('set-cookie')) {
    const parts = cookie.split(';').map((x) => x.trim()),
      name = parts[0].split('=')[0],
      secure = parts.some((x) => /^secure$/i.test(x));
    if (parts.some((x) => /^samesite\s*=\s*none$/i.test(x)) && !secure)
      codes.add('COOKIE_NONE_WITHOUT_SECURE');
    if (name.startsWith('__Secure-') && !secure) codes.add('COOKIE_SECURE_PREFIX');
    if (
      name.startsWith('__Host-') &&
      (!secure ||
        parts.some((x) => /^domain\s*=/i.test(x)) ||
        !parts.some((x) => /^path=\/$/i.test(x)))
    )
      codes.add('COOKIE_HOST_PREFIX');
  }
  const html = get('content-type').some((v) => /^text\/html\s*(?:;|$)/i.test(v));
  if (html) {
    if (!get('content-security-policy').length) codes.add('HTML_CSP_ABSENT');
    const frame =
      get('content-security-policy').some((v) => /(?:^|;)\s*frame-ancestors\s+[^;]+/i.test(v)) ||
      get('x-frame-options').some((v) => /^(deny|sameorigin)$/i.test(v.trim()));
    if (!frame) codes.add('HTML_FRAME_RESTRICTION_UNOBSERVED');
  }
  const hsts = hstsSyntax(get('strict-transport-security'));
  for (const code of hsts.codes) codes.add(code);
  return {
    codes: [...codes],
    coverage: {
      state: bounded ? 'bounded' : 'checked',
      headersChecked: checked,
      htmlObserved: html,
      hstsObserved: get('strict-transport-security').length > 0,
      hstsSyntax: hsts.state,
    },
    notice:
      'Bounded header syntax hints only,not cookie acceptance,HSTS transport/browser state/preload membership or CSP/browser enforcement validation. HTML hints use only observed Content-Type. Policy may be elsewhere or intentionally permissive. No values included,no network.',
  };
}
