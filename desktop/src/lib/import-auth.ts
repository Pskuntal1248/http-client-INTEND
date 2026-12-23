import { ApiRequest } from '../types';
/** Declarative literal helpers only. Never runs a script or retrieves a credential. */
export function postmanAuth(request: ApiRequest, source: unknown): void {
  if (source == null) return;
  if (typeof source !== 'object' || Array.isArray(source))
    throw Error('Invalid Postman authentication');
  const s = source as Record<string, unknown>;
  if (s.type === 'noauth') return;
  if (typeof s.type !== 'string' || !['basic', 'bearer', 'apikey'].includes(s.type))
    throw Error('Postman authentication needs manual migration. No partial import.');
  const rows = s[s.type];
  if (!Array.isArray(rows) || rows.length > 20)
    throw Error('Invalid Postman authentication attributes');
  const values = new Map<string, string>();
  const allowed =
    s.type === 'basic'
      ? ['username', 'password']
      : s.type === 'bearer'
        ? ['token']
        : ['in', 'key', 'value'];
  for (const row of rows) {
    if (
      !row ||
      typeof row !== 'object' ||
      typeof row.key !== 'string' ||
      typeof row.value !== 'string' ||
      !allowed.includes(row.key) ||
      values.has(row.key) ||
      row.value.length > 65536 ||
      row.value.includes('{{') ||
      /[\r\n\0]/.test(row.value)
    )
      throw Error(
        'Postman auth needs unique supported literal text attributes; templates require manual migration.',
      );
    values.set(row.key, row.value);
  }
  const value = (key: string) => values.get(key) || '';
  if (s.type === 'basic')
    request.auth = { kind: 'basic', username: value('username'), secret: value('password') };
  if (s.type === 'bearer') request.auth = { kind: 'bearer', username: '', secret: value('token') };
  if (s.type === 'apikey') {
    if (value('in') !== 'header')
      throw Error('Only explicit header API-key authentication is supported');
    const name = value('key');
    if (
      !name ||
      name.length > 200 ||
      !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) ||
      ['host', 'content-length', 'connection', 'expect', 'upgrade'].includes(name.toLowerCase())
    )
      throw Error('Invalid API-key header name');
    request.auth = { kind: 'apiKey', username: '', secret: value('value'), headerName: name };
  }
}
/** Insomnia literal Basic/Bearer/header API-key only. Never inherits or evaluates templates. */
export function insomniaAuth(request: ApiRequest, source: unknown): void {
  if (source == null) return;
  if (typeof source !== 'object' || Array.isArray(source))
    throw Error('Invalid Insomnia authentication');
  const s = source as Record<string, unknown>;
  if (s.disabled !== undefined && typeof s.disabled !== 'boolean')
    throw Error('Invalid Insomnia auth disabled state');
  if (s.disabled === true) return;
  if (!Object.keys(s).length || s.type === 'none') return;
  if (!['basic', 'bearer', 'apikey'].includes(String(s.type)))
    throw Error('Insomnia authentication needs manual migration;no partial import');
  const keys =
    s.type === 'basic'
      ? ['type', 'disabled', 'username', 'password']
      : s.type === 'bearer'
        ? ['type', 'disabled', 'token', 'prefix']
        : ['type', 'disabled', 'key', 'value', 'addTo'];
  if (Object.keys(s).some((k) => !keys.includes(k)))
    throw Error('Insomnia auth options need manual migration');
  const literal = (key: string) => {
    const v = s[key] ?? '';
    if (
      typeof v !== 'string' ||
      v.length > 65536 ||
      v.includes('{{') ||
      v.includes('{%') ||
      /[\r\n\0]/.test(v)
    )
      throw Error('Insomnia auth needs bounded literal text;templates need manual migration');
    return v;
  };
  if (s.type === 'apikey') {
    const name = literal('key'),
      secret = literal('value');
    if (
      s.addTo !== 'header' ||
      !name ||
      !secret ||
      name.length > 200 ||
      !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) ||
      [
        'host',
        'content-length',
        'transfer-encoding',
        'connection',
        'expect',
        'upgrade',
        'content-type',
        'cookie',
        'authorization',
        'proxy-authorization',
      ].includes(name.toLowerCase())
    )
      throw Error(
        'Insomnia API-key requires nonempty literal header name/value;query,cookie or framing headers need manual migration',
      );
    if (request.headers.some((h) => h.enabled && h.key.toLowerCase() === name.toLowerCase()))
      throw Error('Insomnia API-key conflicts with explicit header');
    request.auth = { kind: 'apiKey', username: '', secret, headerName: name };
    return;
  }
  if (s.type === 'basic') {
    const username = literal('username');
    if (username.includes(':')) throw Error('Basic username cannot contain a colon');
    request.auth = { kind: 'basic', username, secret: literal('password') };
  } else {
    if (s.prefix !== undefined && s.prefix !== 'Bearer')
      throw Error('Custom/empty bearer prefix needs manual migration');
    const token = literal('token');
    if (token.trim() !== token || /\s/.test(token))
      throw Error('Bearer token whitespace needs manual review');
    request.auth = { kind: 'bearer', username: '', secret: token };
  }
  if (request.headers.some((h) => h.enabled && h.key.toLowerCase() === 'authorization'))
    throw Error('Insomnia authentication conflicts with explicit Authorization header');
}
