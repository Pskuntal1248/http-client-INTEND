import { workspacePacks } from './lib/extension-pack';
import type { WorkspacePack } from './lib/extension-pack';
export type Extension = {
  id: string;
  name: string;
  tags: { name: string; kind: string; input?: string }[];
  authHeaders: { name: string; value: string }[];
};
export type Pair = { key: string; value: string; enabled: boolean; secret: boolean };
export type Assertion = { target: string; operator: string; expected: string };
export type ApiRequest = {
  id: string;
  name: string;
  collection: string;
  environmentId?: string;
  protocol: 'http' | 'graphql' | 'websocket' | 'sse' | 'socketio' | 'mqtt' | 'grpc' | 'ai';
  ai?: {
    provider: string;
    model: string;
    system: string;
    maxOutputTokens: number;
    stream?: boolean;
    outputFormat?: 'default' | 'json_object';
    sampling?: { kind: 'temperature' | 'top_p'; value: number };
  };
  method: string;
  url: string;
  headers: Pair[];
  params: Pair[];
  body: string;
  timeoutMs?: number;
  headerTimeoutMs?: number;
  useSessionCookies?: boolean;
  useClientCertificate?: boolean;
  proxyUrl?: string;
  bodyMode?: 'raw' | 'urlencoded' | 'multipart';
  form?: Pair[];
  variables: string;
  operationName?: string;
  jsonComments?: boolean;
  auth: {
    kind: string;
    username: string;
    secret: string;
    claims?: string;
    tokenUrl?: string;
    clientId?: string;
    scope?: string;
    headerName?: string;
    region?: string;
    service?: string;
    pluginId?: string;
  };
  assertions: Assertion[];
  captures: Pair[];
  notes: string;
  upload?: { name: string; data: string; mime: string; fieldName?: string } | null;
};
export type Environment = { id: string; name: string; values: Pair[]; color?: string };
export type Workspace = {
  extensions?: Extension[];
  extensionPacks?: WorkspacePack[];
  folderValues?: FolderValues;
  version: 1;
  name: string;
  requests: ApiRequest[];
  environments: Environment[];
  selectedEnvironment: string;
};
export type FolderValues = Record<string, { key: string; value: string }[]>;
export type Run = {
  imagePreview?: string;
  grpcTrailers?: Pair[];
  grpcMetadataCaptured?: boolean;
  grpcMetadataLimited?: boolean;
  grpcMetadataBytes?: number;
  grpcWriteState?: string;
  grpcSentMessages?: number;
  grpcStatus?: string;
  id: string;
  requestName?: string;
  startedAt?: number;
  requestId: string;
  state: string;
  status: number;
  protocolState?: string;
  headers: Pair[];
  body: string;
  elapsedMs: number;
  bytes: number;
  events: string[];
  error: string;
  warnings?: string[];
  tests: {
    target: string;
    operator: string;
    expected: string;
    passed: boolean;
    assertionResult?: { state: string; code: string };
    schemaResult?: {
      state: string;
      issues?: { path: string; code: string }[];
      unsupported?: { path: string; code: string }[];
    };
  }[];
};
export type AgentResult = {
  draft?: Pick<ApiRequest, 'name' | 'method' | 'url' | 'body' | 'notes'> | null;
  requestId: string;
  answer: string;
  steps: { turn: number; tool: string; result: unknown }[];
  proposal: Partial<Pick<ApiRequest, 'method' | 'url' | 'body' | 'notes' | 'assertions'>> | null;
  provider: string;
  model: string;
  modelCalls: number;
};
export const pair = (): Pair => ({ key: '', value: '', enabled: true, secret: false });
export function blankRequest(collection = 'My collection'): ApiRequest {
  return {
    id: crypto.randomUUID(),
    name: 'Untitled request',
    collection,
    protocol: 'http',
    method: 'GET',
    url: 'http://localhost:8080',
    headers: [],
    params: [],
    body: '',
    variables: '{}',
    auth: { kind: 'none', username: '', secret: '' },
    assertions: [],
    captures: [],
    notes: '',
  };
}
export const emptyWorkspace: Workspace = {
  version: 1,
  name: 'My workspace',
  requests: [],
  environments: [{ id: 'local', name: 'Local', values: [] }],
  selectedEnvironment: 'local',
};
export const sensitive = (key: string) =>
  /token|secret|password|passphrase|passwd|private[-_]?key|session|authorization|cookie|api[-_]?key|credential/i.test(
    key,
  );
export function safeContextUrl(value: string): string {
  try {
    const u = new URL(value);
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol)) return '[URL omitted]';
    u.username = '';
    u.password = '';
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    // Templated or malformed URLs fail closed. No substring query/userinfo can survive.
    return '[Unresolved or invalid URL omitted; resolve it locally before sharing]';
  }
}
export function portable(w: Workspace): Workspace {
  const clean = structuredClone(w);
  delete clean.extensions;
  for (const env of clean.environments)
    for (const v of env.values)
      if (v.secret || sensitive(v.key)) {
        v.secret = true;
        v.value = '';
      }
  for (const r of clean.requests) {
    r.upload = null;
    r.auth.secret = '';
    if (r.auth.claims) r.auth.claims = '{}';
    r.body = '';
    r.variables = '{}';
    r.notes = '';
    r.captures = [];
    if (r.ai) r.ai.system = '';
    r.url = safeContextUrl(r.url);
    if (r.form) for (const p of r.form) p.value = '';
    for (const p of [...r.headers, ...r.params])
      if (p.secret || sensitive(p.key)) {
        p.secret = true;
        p.value = '';
      }
  }
  return clean;
}
export function parseWorkspace(text: string): Workspace {
  if (text.length > 20 * 1024 * 1024) throw Error('Workspace exceeds 20 MB');
  const w: unknown = JSON.parse(text);
  if (!w || typeof w !== 'object') throw Error('Expected workspace object');
  const x = w as Workspace;
  if (
    x.version !== 1 ||
    typeof x.name !== 'string' ||
    !Array.isArray(x.requests) ||
    !Array.isArray(x.environments) ||
    x.requests.length > 10000 ||
    x.environments.length > 100
  )
    throw Error('Unsupported workspace format');
  const allowed = (value: object, keys: string[]) => {
    if (Object.keys(value).some((k) => !keys.includes(k)))
      throw Error('Unsupported workspace fields. No data imported.');
  };
  allowed(x, [
    'version',
    'name',
    'requests',
    'environments',
    'selectedEnvironment',
    'extensionPacks',
    'folderValues',
    'extensions',
  ]);
  if (x.extensionPacks !== undefined) workspacePacks(x.extensionPacks);
  if (x.extensions !== undefined) validateExtensions(x.extensions);
  if (x.folderValues !== undefined) parseFolderValues(x.folderValues);
  const ids = new Set<string>();
  for (const r of x.requests) {
    if (
      !r ||
      typeof r.id !== 'string' ||
      !r.id ||
      ids.has(r.id) ||
      typeof r.name !== 'string' ||
      typeof r.collection !== 'string' ||
      typeof r.url !== 'string' ||
      typeof r.body !== 'string' ||
      typeof r.variables !== 'string' ||
      typeof r.notes !== 'string' ||
      !['http', 'graphql', 'websocket', 'sse', 'socketio', 'mqtt', 'grpc', 'ai'].includes(
        r.protocol,
      ) ||
      !['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(r.method) ||
      !r.auth ||
      typeof r.auth.kind !== 'string'
    )
      throw Error('Invalid request record');
    allowed(r, [
      'id',
      'name',
      'collection',
      'environmentId',
      'protocol',
      'method',
      'url',
      'headers',
      'params',
      'body',
      'variables',
      'auth',
      'assertions',
      'captures',
      'notes',
      'upload',
      'operationName',
      'jsonComments',
      'ai',
      'bodyMode',
      'form',
      'timeoutMs',
      'headerTimeoutMs',
      'useSessionCookies',
      'useClientCertificate',
      'proxyUrl',
    ]);
    if (r.proxyUrl !== undefined) {
      if (typeof r.proxyUrl !== 'string') throw Error('Invalid proxy URL');
      if (r.proxyUrl.trim()) {
        const u = new URL(r.proxyUrl);
        if (
          r.protocol !== 'http' ||
          u.protocol !== 'http:' ||
          !u.port ||
          u.username ||
          u.password ||
          u.hash ||
          u.search ||
          !['', '/'].includes(u.pathname)
        )
          throw Error('Proxy requires HTTP request and http://host:port');
      }
    }
    if (r.useClientCertificate !== undefined && typeof r.useClientCertificate !== 'boolean')
      throw Error('Invalid client certificate opt-in');
    if (r.useSessionCookies !== undefined && typeof r.useSessionCookies !== 'boolean')
      throw Error('Invalid cookie opt-in');
    if (
      r.headerTimeoutMs !== undefined &&
      (!Number.isInteger(r.headerTimeoutMs) ||
        r.headerTimeoutMs < 100 ||
        r.headerTimeoutMs > 300000)
    )
      throw Error('Header timeout must be100..300000ms for HTTP/GraphQL/SSE');
    if (
      r.timeoutMs !== undefined &&
      (!Number.isInteger(r.timeoutMs) || r.timeoutMs < 100 || r.timeoutMs > 300000)
    )
      throw Error('Timeout must be100..300000ms');
    if (r.bodyMode !== undefined && !['raw', 'urlencoded', 'multipart'].includes(r.bodyMode))
      throw Error('Invalid body mode');
    if (
      r.form !== undefined &&
      (!Array.isArray(r.form) ||
        r.form.length > 1000 ||
        r.form.some(
          (p) =>
            !p ||
            typeof p.key !== 'string' ||
            typeof p.value !== 'string' ||
            typeof p.enabled !== 'boolean' ||
            typeof p.secret !== 'boolean' ||
            Object.keys(p).some((k) => !['key', 'value', 'enabled', 'secret'].includes(k)),
        ))
    )
      throw Error('Invalid form rows');
    if (r.ai !== undefined) {
      allowed(r.ai, [
        'provider',
        'model',
        'system',
        'maxOutputTokens',
        'stream',
        'sampling',
        'outputFormat',
      ]);
      if (
        r.ai.outputFormat !== undefined &&
        !['default', 'json_object'].includes(r.ai.outputFormat)
      )
        throw Error('Invalid AI output format');
      if (r.ai.sampling !== undefined) {
        const q = r.ai.sampling;
        allowed(q, ['kind', 'value']);
        if (
          !['temperature', 'top_p'].includes(q.kind) ||
          typeof q.value !== 'number' ||
          !Number.isFinite(q.value) ||
          q.value < 0 ||
          q.value > (q.kind === 'temperature' ? 2 : 1)
        )
          throw Error('Invalid AI sampling override');
      }
      if (r.ai.stream !== undefined && typeof r.ai.stream !== 'boolean')
        throw Error('Invalid AI stream');
      if (
        !['openai', 'anthropic', 'gemini', 'openrouter', 'custom'].includes(r.ai.provider) ||
        typeof r.ai.model !== 'string' ||
        r.ai.model.length > 200 ||
        typeof r.ai.system !== 'string' ||
        r.ai.system.length > 10000 ||
        !Number.isInteger(r.ai.maxOutputTokens) ||
        r.ai.maxOutputTokens < 1 ||
        r.ai.maxOutputTokens > 8192
      )
        throw Error('Invalid AI request settings');
    }
    if (r.jsonComments !== undefined && typeof r.jsonComments !== 'boolean')
      throw Error('Invalid JSON comment mode');
    allowed(r.auth, [
      'kind',
      'username',
      'secret',
      'claims',
      'tokenUrl',
      'clientId',
      'scope',
      'headerName',
      'region',
      'service',
      'pluginId',
    ]);
    if (r.auth.kind === 'plugin' && !['http', 'graphql'].includes(r.protocol))
      throw Error('Auth extensions support HTTP/GraphQL only');
    if (
      ![
        'none',
        'basic',
        'bearer',
        'apiKey',
        'jwt',
        'oauth2',
        'awsSigV4',
        'digest',
        'plugin',
        '',
      ].includes(r.auth.kind) ||
      Object.values(r.auth).some((v) => typeof v !== 'string')
    )
      throw Error('Invalid authentication');
    ids.add(r.id);
    if (
      r.id.length > 200 ||
      !r.name.trim() ||
      r.name.length > 500 ||
      r.collection.length > 1200 ||
      r.url.length > 8192 ||
      new TextEncoder().encode(r.body).length > 2 * 1024 * 1024
    )
      throw Error('Request exceeds supported metadata/body limits');
    if (r.operationName !== undefined && typeof r.operationName !== 'string')
      throw Error('Invalid GraphQL operation name');
    if (r.upload != null) {
      const u = r.upload;
      if (
        typeof u !== 'object' ||
        typeof u.name !== 'string' ||
        typeof u.data !== 'string' ||
        typeof u.mime !== 'string' ||
        r.protocol !== 'http' ||
        u.data.length > 14 * 1024 * 1024 ||
        u.name.length > 255 ||
        /[\r\n"]/.test(u.name) ||
        u.mime.length > 150 ||
        /[\r\n]/.test(u.mime)
      )
        throw Error('Invalid upload');
      allowed(u, ['name', 'data', 'mime', 'fieldName']);
      if (
        u.fieldName !== undefined &&
        (typeof u.fieldName !== 'string' || !/^[A-Za-z0-9_.-]{1,200}$/.test(u.fieldName))
      )
        throw Error('Invalid file field name');
    }
    for (const rows of [r.headers, r.params, r.captures])
      if (
        !Array.isArray(rows) ||
        rows.length > 1000 ||
        rows.some(
          (p) =>
            !p ||
            typeof p.key !== 'string' ||
            typeof p.value !== 'string' ||
            typeof p.enabled !== 'boolean' ||
            typeof p.secret !== 'boolean',
        )
      )
        throw Error('Invalid request rows');
    for (const rows of [r.headers, r.params, r.captures])
      for (const row of rows) allowed(row, ['key', 'value', 'enabled', 'secret']);
    if (
      !Array.isArray(r.assertions) ||
      r.assertions.length > 1000 ||
      r.assertions.some(
        (a) =>
          !a ||
          typeof a.target !== 'string' ||
          typeof a.operator !== 'string' ||
          typeof a.expected !== 'string',
      )
    )
      throw Error('Invalid assertions');
    for (const assertion of r.assertions) allowed(assertion, ['target', 'operator', 'expected']);
  }
  for (const env of x.environments)
    if (
      !env ||
      typeof env.id !== 'string' ||
      !env.id ||
      typeof env.name !== 'string' ||
      !Array.isArray(env.values) ||
      env.values.some(
        (p) =>
          !p ||
          typeof p.key !== 'string' ||
          typeof p.value !== 'string' ||
          typeof p.secret !== 'boolean',
      )
    )
      throw Error('Invalid environment');
  for (const env of x.environments) {
    allowed(env, ['id', 'name', 'values', 'color']);
    if (
      env.color !== undefined &&
      !['neutral', 'red', 'amber', 'green', 'blue', 'violet'].includes(env.color)
    )
      throw Error('Invalid environment color');
    for (const row of env.values) {
      allowed(row, ['key', 'value', 'enabled', 'secret']);
      if (typeof row.enabled !== 'boolean') throw Error('Invalid environment enabled flag');
    }
  }
  const envIds = new Set(x.environments.map((e) => e.id));
  if (
    envIds.size !== x.environments.length ||
    !envIds.has(x.selectedEnvironment) ||
    x.requests.some(
      (r) =>
        r.environmentId !== undefined &&
        (typeof r.environmentId !== 'string' || !envIds.has(r.environmentId)),
    )
  )
    throw Error('Invalid environment binding or duplicate ID');
  return x;
}
export function localLint(r: ApiRequest): string[] {
  const issues: string[] = [];
  if (r.protocol === 'http' && r.body.trim().startsWith('{'))
    try {
      JSON.parse(r.body);
    } catch {
      issues.push('Body looks like JSON but is invalid.');
    }
  if (['GET', 'HEAD'].includes(r.method) && r.body.trim())
    issues.push('GET/HEAD body is not portable.');
  if (r.url.includes('{{')) issues.push('Resolve environment placeholders before sending.');
  if (!issues.length)
    issues.push('No basic lint issues found. This is not an API correctness check.');
  return issues;
}

export type RunnerDataRow = Record<string, string>;

export function parseFolderValues(value: unknown): FolderValues {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('folderValues must be an object of folder paths to rows');
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 200) throw Error('folderValues supports at most 200 folder records');
  const out: FolderValues = {};
  for (const [path, rows] of entries) {
    const parts = path.split('/');
    if (
      !path ||
      path.length > 1200 ||
      parts.length > 12 ||
      parts.some((x) => !x || x !== x.trim() || x === '.' || x === '..' || x.length > 100)
    )
      throw Error('Invalid folder path in folderValues');
    if (!Array.isArray(rows) || rows.length > 200)
      throw Error('folderValues rows must be arrays of at most 200 rows');
    const seen = new Set<string>();
    out[path] = rows.map((row) => {
      if (
        !row ||
        typeof row !== 'object' ||
        Array.isArray(row) ||
        Object.keys(row as object).some((k) => !['key', 'value'].includes(k))
      )
        throw Error('folderValues rows need only key and value');
      const r = row as { key: unknown; value: unknown };
      if (
        typeof r.key !== 'string' ||
        typeof r.value !== 'string' ||
        !/^[A-Za-z_][A-Za-z0-9_.-]{0,99}$/.test(r.key) ||
        sensitive(r.key) ||
        seen.has(r.key) ||
        new TextEncoder().encode(r.value).length > 4096 ||
        r.value.includes('{{')
      )
        throw Error(
          'folderValues needs unique ordinary literal keys and 4KB values; secret-like names and templates are refused',
        );
      seen.add(r.key);
      return { key: r.key, value: r.value };
    });
  }
  if (new TextEncoder().encode(JSON.stringify(out)).length > 1024 * 1024)
    throw Error('folderValues exceeds 1 MB');
  return out;
}
export function folderValuesIn(text: string): FolderValues | undefined {
  const parsed: unknown = JSON.parse(text);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'folderValues' in parsed)
    return parseFolderValues((parsed as Record<string, unknown>).folderValues);
  return undefined;
}
export function withFolderValues(text: string, records: FolderValues | undefined): string {
  const parsed = JSON.parse(text) as Record<string, unknown>;
  if (records === undefined) delete parsed.folderValues;
  else parsed.folderValues = records;
  return JSON.stringify(parsed, null, 2);
}

export function validateExtensions(packs: unknown): asserts packs is Extension[] {
  if (
    !Array.isArray(packs) ||
    packs.length > 32 ||
    new TextEncoder().encode(JSON.stringify(packs)).length > 65536
  )
    throw Error('Extensions need an array, at most 32 packs/64 KB');
  const ids = new Set<string>();
  for (const p of packs) {
    if (
      !p ||
      Object.keys(p).some((k) => !['id', 'name', 'tags', 'authHeaders'].includes(k)) ||
      typeof p.id !== 'string' ||
      !/^[a-z][a-z0-9_]{0,31}$/.test(p.id) ||
      ids.has(p.id) ||
      typeof p.name !== 'string' ||
      !p.name.trim() ||
      p.name.length > 100 ||
      !Array.isArray(p.tags) ||
      p.tags.length > 32 ||
      !Array.isArray(p.authHeaders) ||
      p.authHeaders.length > 16
    )
      throw Error('Invalid extension pack');
    ids.add(p.id);
    const names = new Set<string>();
    for (const t of p.tags) {
      if (
        !t ||
        Object.keys(t).some((k) => !['name', 'kind', 'input'].includes(k)) ||
        typeof t.name !== 'string' ||
        !/^[a-z][a-z0-9_]{0,31}$/.test(t.name) ||
        names.has(t.name) ||
        !['uuid', 'timestamp', 'sha256'].includes(t.kind) ||
        (t.input !== undefined &&
          (typeof t.input !== 'string' || t.input.length > 4096 || t.kind !== 'sha256'))
      )
        throw Error('Invalid extension tag');
      names.add(t.name);
    }
    names.clear();
    for (const h of p.authHeaders) {
      if (
        !h ||
        Object.keys(h).some((k) => !['name', 'value'].includes(k)) ||
        typeof h.name !== 'string' ||
        !/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(h.name) ||
        names.has(h.name.toLowerCase()) ||
        [
          'host',
          'content-length',
          'connection',
          'expect',
          'upgrade',
          'cookie',
          'proxy-authorization',
          'proxy-authenticate',
        ].includes(h.name.toLowerCase()) ||
        typeof h.value !== 'string' ||
        h.value.length > 4096 ||
        /[\r\n]/.test(h.value) ||
        !h.value.includes('{{authSecret}}')
      )
        throw Error('Invalid auth extension header; use session {{authSecret}} placeholder');
      names.add(h.name.toLowerCase());
    }
  }
}
