import { responsePolicies } from './security-policy';
import type { ApiRequest, Run } from '../types';
import { reviewContent } from './security-content';
export type SecurityFinding = { level: 'warning' | 'info'; code: string; message: string };
export function passiveSecurity(request: ApiRequest, run?: Run) {
  const findings: SecurityFinding[] = [];
  const add = (level: SecurityFinding['level'], code: string, message: string) =>
    findings.push({ level, code, message });
  let url: URL | undefined;
  try {
    url = new URL(request.url);
  } catch {
    add(
      'info',
      'URL_UNRESOLVED',
      'Request URL is invalid or still templated; transport checks incomplete.',
    );
  }
  if (url) {
    if (['http:', 'ws:'].includes(url.protocol))
      add(
        'warning',
        'CLEARTEXT',
        'Cleartext transport can expose credentials and content. Local development may be intentional.',
      );
    if (url.username || url.password)
      add(
        'warning',
        'URL_CREDENTIALS',
        'URL contains credentials. Move credentials to reviewed authentication settings.',
      );
    if ([...url.searchParams.keys()].some((k) => /token|secret|password|api.?key|session/i.test(k)))
      add(
        'warning',
        'QUERY_SECRET_NAME',
        'A query parameter has a credential-like name. Query URLs can be logged. Values are omitted from this report.',
      );
  }
  if (
    url &&
    ['http:', 'ws:'].includes(url.protocol) &&
    request.auth.kind !== 'none' &&
    request.auth.kind !== ''
  )
    add(
      'warning',
      'AUTH_CLEARTEXT',
      'Authentication is configured over cleartext transport. This configuration review does not verify actual substituted credentials or wire traffic.',
    );
  if (request.auth.kind === 'jwt') {
    try {
      const claims = JSON.parse(request.auth.claims || '{}');
      if (!Object.prototype.hasOwnProperty.call(claims, 'exp'))
        add(
          'info',
          'JWT_NO_EXP_CONFIG',
          'Configured JWT claims omit exp. Review token lifetime requirements; no signature or server acceptance check performed.',
        );
    } catch {
      add(
        'info',
        'JWT_CLAIMS_UNRESOLVED',
        'JWT claims cannot be parsed locally; authentication review incomplete.',
      );
    }
  }
  if (
    request.headers.some(
      (h) => h.enabled && /^(authorization|cookie|x-api-key)$/i.test(h.key) && h.value && !h.secret,
    )
  )
    add(
      'warning',
      'UNMARKED_CREDENTIAL_HEADER',
      'A credential-like header has a nonempty value without an explicit secret flag. Review its storage and disclosure handling.',
    );
  const policy =
    run?.state === 'complete' && run.requestId === request.id
      ? responsePolicies(run.headers)
      : null;
  for (const code of policy?.codes || [])
    add(
      'info',
      code,
      (
        {
          COOKIE_NONE_WITHOUT_SECURE:
            'SameSite=None cookie lacks Secure;modern browser acceptance normally requires Secure.',
          COOKIE_SECURE_PREFIX: 'A __Secure- cookie lacks Secure.',
          COOKIE_HOST_PREFIX: 'A __Host- cookie lacks Secure or exact Path=/,or includes Domain.',
          HSTS_MULTIPLE_FIELDS:
            'Multiple HSTS header fields observed;effective browser choice is not checked.',
          HSTS_DUPLICATE_DIRECTIVE:
            'Duplicate HSTS directive observed;header acceptance is not established.',
          HSTS_SYNTAX_INCOMPLETE: 'HSTS syntax exceeds this checker bound;no policy conclusion.',
          HSTS_SYNTAX_UNRESOLVED:
            'HSTS syntax is outside the narrow unquoted directive subset or malformed;not a browser rejection verdict.',
          HSTS_MAX_AGE_MISSING: 'No max-age directive observed in an HSTS field.',
          HSTS_DISABLE_DIRECTIVE:
            'HSTS max-age=0 observed;this requests removal of the host policy when accepted over HTTPS,not deletion of independent subdomain policies.',
          HSTS_PRELOAD_REQUIREMENTS_UNOBSERVED:
            'HSTS preload token lacks includeSubDomains or one-year max-age in the same field;preload membership is never checked.',
          HSTS_EXTENSION_UNCHECKED:
            'Unrecognized HSTS extension directive omitted from syntax interpretation.',
          HTML_CSP_ABSENT:
            'HTML response has no enforcing Content-Security-Policy header observed.',
          HTML_FRAME_RESTRICTION_UNOBSERVED:
            'HTML response has no recognized frame-ancestors directive or DENY/SAMEORIGIN X-Frame-Options observed.',
        } as Record<string, string>
      )[code] + ' Bounded syntax hint only;values omitted,no browser enforcement check.',
    );
  const matching = run?.state === 'complete' && run.requestId === request.id;
  const content = [
    reviewContent('request', request.body, [
      ...request.headers,
      ...request.params,
      ...(request.form || []),
    ]),
  ];
  if (matching) content.push(reviewContent('response', run.body || '', run.headers));
  for (const c of content)
    for (const code of c.codes)
      add(
        'warning',
        c.source.toUpperCase() + '_' + code,
        (
          {
            PRIVATE_KEY_MARKER:
              'Private-key delimiter observed. This does not verify key validity.',
            JWT_SHAPE:
              'JWT-like text observed. This may be a harmless fixture or intended token; no token validation performed.',
            ACCESS_KEY_SHAPE:
              'Access-key-like text observed. No credential validity check performed.',
            CREDENTIAL_FIELD:
              'Nonempty credential-named field observed. This may be intentional; review storage and disclosure.',
            SENSITIVE_FIELD:
              'Nonempty sensitive-data-named field observed. Name-only heuristic; no personal-data classification guarantee.',
          } as Record<string, string>
        )[code] + ' Values and field names omitted.',
      );
  if (matching && policy?.coverage.hstsObserved && url?.protocol === 'http:')
    add(
      'info',
      'HSTS_CLEARTEXT_IGNORED',
      'HSTS header observed with a configured HTTP URL; browsers ignore HSTS received over HTTP. Redirect/final TLS/browser state is not verified.',
    );
  if (
    matching &&
    policy?.coverage.hstsObserved &&
    url &&
    (url.hostname.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname))
  )
    add(
      'info',
      'HSTS_IP_HOST',
      'Configured URL uses an IP literal;IP addresses cannot be HSTS hosts. Final host/browser state is not verified.',
    );
  if (matching) {
    const get = (name: string) =>
      run.headers.filter((h) => h.key.toLowerCase() === name).map((h) => h.value);
    const headers = run.headers;
    const cookies = get('set-cookie');
    if (cookies.some((v) => !/(?:^|;)\s*secure(?:;|$)/i.test(v)))
      add('warning', 'COOKIE_SECURE', 'At least one Set-Cookie lacks Secure. Values are omitted.');
    if (cookies.some((v) => !/(?:^|;)\s*httponly(?:;|$)/i.test(v)))
      add(
        'warning',
        'COOKIE_HTTPONLY',
        'At least one Set-Cookie lacks HttpOnly. Some client-readable cookies may be intentional.',
      );
    if (cookies.some((v) => !/(?:^|;)\s*samesite=(strict|lax|none)(?:;|$)/i.test(v)))
      add('info', 'COOKIE_SAMESITE', 'At least one Set-Cookie lacks an explicit SameSite policy.');
    if (
      get('access-control-allow-origin').includes('*') &&
      get('access-control-allow-credentials').some((v) => v.toLowerCase() === 'true')
    )
      add(
        'warning',
        'CORS_WILDCARD_CREDENTIALS',
        'Wildcard CORS origin combined with credentials is an invalid browser configuration.',
      );
    if (url?.protocol === 'https:' && !get('strict-transport-security').length)
      add(
        'info',
        'HSTS_ABSENT',
        'No HSTS header observed. Whether it is required depends on deployment and client context.',
      );
    if (headers.some((h) => /^(server|x-powered-by)$/i.test(h.key)))
      add(
        'info',
        'SERVER_DISCLOSURE',
        'Server or framework metadata header observed. Header values omitted.',
      );
    if (!get('x-content-type-options').some((v) => v.toLowerCase() === 'nosniff'))
      add(
        'info',
        'NOSNIFF_ABSENT',
        'No X-Content-Type-Options:nosniff observed. Applicability depends on response/browser use.',
      );
  }
  return {
    kind: 'passive-security-v3',
    policyCoverage: policy?.coverage || null,
    policyNotice: policy?.notice || 'No matching completed response policy review.',
    contentCoverage: content,
    requestId: request.id,
    runId: matching ? run.id : null,
    responseChecked: matching,
    findings,
    limits: [
      'Passive heuristics only over selected request/current response.',
      'Content checks:256KiB aggregate per source,2000 enabled fields,10000 JSON nodes,depth32. Oversized fields skipped,not truncated. Checked means bounded heuristics ran,not absence of secrets.',
      'No base64/URL decoding,token validation,entropy analysis or complete PII/secret detection.',
      'No scanning, probing, exploitation or network requests.',
      'No compliance, vulnerability-free or penetration-test claim.',
      'Report omits URL/header/body values but request IDs and findings can still be private.',
    ],
  };
}
