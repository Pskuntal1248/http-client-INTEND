import { blankRequest, emptyWorkspace, parseWorkspace, sensitive } from '../types';
import type { Pair, Workspace } from '../types';
/** HAR1.2 request-only data conversion. Never follows URLs or executes metadata. */
export function fromHar(text: string): Workspace {
  if (new TextEncoder().encode(text).length > 20 * 1024 * 1024) throw Error('HAR exceeds20MB');
  const doc = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (
    doc?.log?.version !== '1.2' ||
    !Array.isArray(doc.log.entries) ||
    !doc.log.entries.length ||
    doc.log.entries.length > 1000
  )
    throw Error('Expected HAR1.2 with1..1000entries');
  let bytes = 0;
  const literal = (x: unknown, max = 65536) => {
    if (
      typeof x !== 'string' ||
      x.length > max ||
      x.includes('{{') ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x)
    )
      throw Error('HAR value outside bounded literal text subset');
    bytes += new TextEncoder().encode(x).length;
    if (bytes > 4 * 1024 * 1024) throw Error('HAR request text exceeds4MB');
    return x;
  };
  const rows = (v: unknown, header = false): Pair[] => {
    if (!Array.isArray(v) || v.length > 1000) throw Error('HAR rows must be arrays of at most1000');
    return v.map((p) => {
      if (!p || typeof p !== 'object') throw Error('Invalid HAR row');
      const key = literal(p.name, 500),
        value = literal(p.value);
      if (header && (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key) || /[\r\n]/.test(value)))
        throw Error('Invalid HAR header');
      const secret = sensitive(key);
      return { key, value: secret ? '' : value, enabled: true, secret };
    });
  };
  const requests = doc.log.entries.map((entry: any, index: number) => {
    const q = entry?.request;
    if (
      !q ||
      !['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(q.method) ||
      !['HTTP/1.0', 'HTTP/1.1', 'HTTP/2', 'HTTP/2.0', 'HTTP/3', 'HTTP/3.0'].includes(q.httpVersion)
    )
      throw Error('Unsupported HAR request method/protocol');
    const raw = literal(q.url, 8192);
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      throw Error('HAR URL must be absolute HTTP(S)');
    }
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.hash)
      throw Error('HAR URL credentials/fragments/nonHTTP refused');
    if (!Array.isArray(q.cookies) || q.cookies.length > 1000)
      throw Error('Invalid HAR cookie metadata');
    if (q.postData === undefined && typeof q.bodySize === 'number' && q.bodySize > 0)
      throw Error('HAR request body missing despite positive bodySize');
    const params = rows(q.queryString);
    const actual = [...u.searchParams];
    if (
      params.length !== actual.length ||
      params.some((p, i) => p.key !== actual[i][0] || q.queryString[i].value !== actual[i][1])
    )
      throw Error('HAR queryString differs from URL;reconcile before import');
    const r = blankRequest('HAR capture');
    r.name = 'HAR entry ' + (index + 1);
    r.method = q.method;
    r.url = u.origin + u.pathname;
    r.params = params;
    r.headers = rows(q.headers, true).filter(
      (p) =>
        ![
          'host',
          'content-length',
          'connection',
          'transfer-encoding',
          'accept-encoding',
          'upgrade',
          'te',
          'trailer',
          'proxy-connection',
        ].includes(p.key.toLowerCase()),
    );
    if (
      r.headers.some(
        (h) => h.key.toLowerCase() === 'content-encoding' && h.value.toLowerCase() !== 'identity',
      )
    )
      throw Error('HAR encoded request bodies unsupported');
    r.assertions = [];
    r.notes =
      'HAR1.2 request-only draft in capture array order, not timing/dependency replay. Review before Send/Save. Cookies/session state, browser transport/framing headers, response bodies/status, timing/cache/redirect chaining and metadata excluded. Sensitive-name rows blanked and marked secret;re-enter intentionally. Ordinary URLs/headers/body may remain private. Query re-encoded from decoded ordered rows,not wire-byte replay. No assertion inferred from captured response.';
    if (q.cookies.length)
      r.notes +=
        ' Captured cookie metadata was omitted;authentication/session reproduction incomplete.';
    if (q.postData !== undefined) {
      const p = q.postData;
      if (
        !p ||
        typeof p !== 'object' ||
        typeof p.mimeType !== 'string' ||
        p.mimeType.length > 200 ||
        /[\r\n]/.test(p.mimeType) ||
        p.encoding !== undefined ||
        p._encoding !== undefined
      )
        throw Error('Unsupported HAR body metadata/encoding');
      const mime = p.mimeType.toLowerCase().split(';')[0].trim();
      if (p.text !== undefined && p.params !== undefined)
        throw Error('HAR postData text/params are mutually exclusive');
      if (p.params !== undefined) {
        if (mime !== 'application/x-www-form-urlencoded')
          throw Error('Only URL-encoded HAR parameter bodies supported');
        if (
          !Array.isArray(p.params) ||
          p.params.some(
            (x: any) =>
              !x ||
              x.fileName !== undefined ||
              x.contentType !== undefined ||
              Object.keys(x).some((k) => !['name', 'value', 'comment'].includes(k)),
          )
        )
          throw Error('HAR file/part metadata unsupported');
        r.bodyMode = 'urlencoded';
        r.form = rows(p.params.map((x: any) => ({ ...x, value: x.value ?? '' })));
      } else if (p.text !== undefined) {
        if (
          !(
            /^text\//.test(mime) ||
            /^(application\/(?:json|xml|graphql|x-www-form-urlencoded)|application\/[a-z0-9.+-]+\+(?:json|xml))$/.test(
              mime,
            )
          ) ||
          /charset\s*=\s*(?!utf-8(?:\s|;|$))/i.test(p.mimeType)
        )
          throw Error('HAR raw body supports declared UTF8 text/JSON/XML/GraphQL/form only');
        r.body = literal(p.text, 2 * 1024 * 1024);
      } else throw Error('HAR body text/params missing');
      const types = r.headers.filter((h) => h.key.toLowerCase() === 'content-type');
      if (
        types.length > 1 ||
        (types.length === 1 && types[0].value.toLowerCase() !== p.mimeType.toLowerCase())
      )
        throw Error('HAR Content-Type conflicts with postData');
      if (!types.length)
        r.headers.push({ key: 'Content-Type', value: p.mimeType, enabled: true, secret: false });
    }
    return r;
  });
  const w = { ...structuredClone(emptyWorkspace), name: 'HAR request capture', requests };
  parseWorkspace(JSON.stringify(w));
  return w;
}
