import { fromHar } from './har-import';
import { insomniaAuth } from './import-auth';
import { mergeWorkspacePacks } from './extension-pack';
import { applyInsomniaV4Environments } from './insomnia-v4-environments';
import { insomniaEnvironments, convertInsomniaTemplates } from './insomnia-environments';
import { unzipSync } from 'fflate';
import { parseDocument } from 'yaml';
import {
  Workspace,
  ApiRequest,
  emptyWorkspace,
  blankRequest,
  pair,
  parseWorkspace,
  sensitive,
} from '../types';
import { fromOpenApi, fromPostman } from './importers';
import { normalizeCollection } from './collections';
export type ImportResult = { workspace: Workspace; warnings: string[]; sources: string[] };
const MAX = 20 * 1024 * 1024;
export function structured(text: string): unknown {
  if (text.length > MAX) throw Error('Import exceeds 20 MB');
  try {
    return JSON.parse(text);
  } catch {
    const doc = parseDocument(text, { uniqueKeys: true });
    if (doc.errors.length) throw Error('Invalid JSON/YAML document');
    return doc.toJS({ maxAliasCount: 20 });
  }
}
function workspace(name: string, requests: ApiRequest[]): Workspace {
  return { ...structuredClone(emptyWorkspace), name, requests };
}
export function fromInsomnia(text: string): Workspace {
  const doc = structured(text) as Record<string, any>;
  if (doc.type === 'environment.insomnia.rest/5.0') {
    const w = workspace(String(doc.name || 'Insomnia environment'), []);
    w.environments = insomniaEnvironments(doc.environments || doc, doc.name);
    w.selectedEnvironment = w.environments[0].id;
    return w;
  }
  if (doc.type === 'collection.insomnia.rest/5.0') {
    if (doc.authentication && Object.keys(doc.authentication).length)
      throw Error('Insomnia inherited collection authentication needs manual migration');
    if (!Array.isArray(doc.collection)) throw Error('Expected Insomnia v5 collection');
    const resources: any[] = [
      { _id: 'import-root', _type: 'workspace', name: doc.name || 'Insomnia import' },
    ];
    let count = 0;
    const visit = (items: any[], parentId: string, depth = 0) => {
      if (depth > 12) throw Error('Insomnia folder nesting exceeds 12 levels');
      for (const item of items) {
        if (!item || typeof item !== 'object' || ++count > 10000)
          throw Error('Invalid or oversized Insomnia collection');
        const id = 'import-' + count;
        if (item.environment && Object.keys(item.environment).length)
          throw Error('Folder environment inheritance needs manual migration');
        if (Array.isArray(item.children)) {
          resources.push({
            _id: id,
            _type: 'request_group',
            parentId,
            name: item.name || 'Folder',
            authentication: item.authentication,
            headers: item.headers,
          });
          visit(item.children, id, depth + 1);
        } else {
          if (
            !['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(item.method) ||
            item.protoMethodName ||
            item.protoFileId
          )
            throw Error(
              'Insomnia v5 collection includes an unsupported protocol/method; migrate it separately. No partial import.',
            );
          resources.push({ ...item, _id: id, _type: 'request', parentId });
        }
      }
    };
    visit(doc.collection, 'import-root');
    const w = fromInsomnia(JSON.stringify({ resources }));
    if (doc.environments !== undefined) {
      w.environments = insomniaEnvironments(doc.environments, doc.name);
      w.selectedEnvironment = w.environments[0].id;
    }
    return convertInsomniaTemplates(w);
  }
  if (!Array.isArray(doc.resources))
    throw Error('Expected Insomnia resources export or v5 collection');
  const records = new Map<string, any>(doc.resources.map((r: any) => [r._id, r]));
  const requests: ApiRequest[] = [],
    requestOrigins = new Map<string, string>();
  const activeAuth = (auth: any): boolean => {
    if (auth == null) return false;
    if (
      typeof auth !== 'object' ||
      Array.isArray(auth) ||
      (auth.disabled !== undefined && typeof auth.disabled !== 'boolean')
    )
      throw Error('Invalid Insomnia authentication');
    if (auth.disabled === true || Object.keys(auth).length === 0) return false;
    if (typeof auth.type !== 'string') throw Error('Insomnia authentication type missing');
    return true;
  };
  const validateAuth = (auth: any) => {
    if (!activeAuth(auth)) return;
    if (auth.type === 'none' && Object.keys(auth).some((k) => !['type', 'disabled'].includes(k)))
      throw Error('Insomnia none authentication has unsupported options');
    insomniaAuth(blankRequest('Auth validation'), auth);
  };
  for (const record of doc.resources)
    if (record._type === 'request_group') {
      if (record.headers !== undefined && (!Array.isArray(record.headers) || record.headers.length))
        throw Error('Insomnia inherited folder headers need manual migration');
      validateAuth(record.authentication);
    }
  const resolvedAuth = (raw: any) => {
    validateAuth(raw.authentication);
    if (activeAuth(raw.authentication)) return raw.authentication;
    let id = raw.parentId;
    const seen = new Set<string>();
    while (id && records.has(id)) {
      if (seen.has(id) || seen.size >= 13)
        throw Error('Invalid or cyclic Insomnia authentication hierarchy');
      seen.add(id);
      const parent = records.get(id);
      if (parent._type === 'workspace') {
        if (parent.authentication && Object.keys(parent.authentication).length)
          throw Error('Insomnia workspace authentication needs manual migration');
        break;
      }
      if (parent._type !== 'request_group')
        throw Error('Unsupported Insomnia authentication parent');
      if (activeAuth(parent.authentication)) return parent.authentication;
      id = parent.parentId;
    }
    return undefined;
  };
  const folder = (id: string, seen = new Set<string>()): string => {
    if (!id || !records.has(id)) return 'Insomnia import';
    if (seen.has(id) || seen.size > 12) throw Error('Invalid or cyclic Insomnia folder tree');
    seen.add(id);
    const p = records.get(id);
    if (p._type === 'workspace' && p.authentication && Object.keys(p.authentication).length)
      throw Error('Insomnia workspace authentication needs manual migration');
    if (p._type === 'workspace') return String(p.name || 'Insomnia import');
    return folder(p.parentId, seen) + '/' + String(p.name || 'Folder');
  };
  for (const raw of doc.resources) {
    if (raw._type !== 'request') continue;
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(raw.method))
      continue;
    const r = blankRequest(normalizeCollection(folder(raw.parentId)));
    requestOrigins.set(r.id, raw.parentId);
    r.name = String(raw.name || 'Imported request');
    r.method = raw.method;
    r.url = String(raw.url || '');
    r.headers = (raw.headers || []).map((p: any) => ({
      ...pair(),
      key: String(p.name || ''),
      value: String(p.value || ''),
      enabled: !p.disabled,
    }));
    r.params = (raw.parameters || []).map((p: any) => ({
      ...pair(),
      key: String(p.name || ''),
      value: String(p.value || ''),
      enabled: !p.disabled,
    }));
    insomniaAuth(r, resolvedAuth(raw));
    r.body = String(raw.body?.text || '');
    const mime = raw.body?.mimeType;
    if (raw.body?.fileName || mime === 'application/octet-stream')
      throw Error(
        'Insomnia external file body needs manual migration. No file reads or partial import.',
      );
    if (['application/x-www-form-urlencoded', 'multipart/form-data'].includes(mime)) {
      if (
        !raw.body ||
        typeof raw.body !== 'object' ||
        Array.isArray(raw.body) ||
        Object.keys(raw.body).some((k) => !['mimeType', 'params', 'text'].includes(k)) ||
        (raw.body.text !== undefined && typeof raw.body.text !== 'string') ||
        !Array.isArray(raw.body.params) ||
        raw.body.params.length > 1000 ||
        r.body.trim()
      )
        throw Error(
          'Insomnia form requires at most1000explicit params,no mixed raw text or custom body options',
        );
      r.bodyMode = mime === 'multipart/form-data' ? 'multipart' : 'urlencoded';
      r.form = raw.body.params.map((p: any) => {
        if (
          !p ||
          typeof p !== 'object' ||
          Array.isArray(p) ||
          Object.keys(p).some(
            (k) =>
              !['name', 'value', 'disabled', 'type', 'id', 'description', 'multiline'].includes(k),
          ) ||
          (p.description !== undefined && typeof p.description !== 'string') ||
          (p.id !== undefined && typeof p.id !== 'string') ||
          (p.multiline !== undefined && !['string', 'boolean'].includes(typeof p.multiline)) ||
          typeof p.name !== 'string' ||
          typeof p.value !== 'string' ||
          (p.disabled !== undefined && typeof p.disabled !== 'boolean') ||
          p.fileName ||
          p.file ||
          (p.type && p.type !== 'text') ||
          p.name.length > 500 ||
          p.value.length > 65536
        )
          throw Error(
            'Insomnia form supports bounded literal text parts only;files,part MIME and custom options require manual migration',
          );
        return {
          ...pair(),
          key: p.name,
          value: p.value,
          enabled: !p.disabled,
          secret: sensitive(p.name),
        };
      });
      if (r.headers.some((h) => h.enabled && /^(content-length|transfer-encoding)$/i.test(h.key)))
        throw Error('Imported form transport framing headers need manual migration');
      if (
        r.bodyMode === 'multipart' &&
        r.headers.some((h) => h.enabled && h.key.toLowerCase() === 'content-type')
      )
        throw Error(
          'Multipart explicit Content-Type/boundary needs manual migration;INTEND generates its own boundary',
        );
    } else if (raw.body?.params)
      throw Error('Insomnia params body needs a supported explicit form MIME type');
    if (mime === 'application/graphql') {
      let payload;
      try {
        payload = JSON.parse(r.body);
      } catch {
        throw Error('Insomnia GraphQL envelope must be valid JSON');
      }
      if (!payload || typeof payload.query !== 'string')
        throw Error('Insomnia GraphQL query must be text');
      let variables = payload.variables ?? {};
      if (typeof variables === 'string') {
        try {
          variables = JSON.parse(variables.trim() || '{}');
        } catch {
          throw Error(
            'Insomnia GraphQL variables must be valid JSON; template expressions need manual migration',
          );
        }
      }
      if (!variables || typeof variables !== 'object' || Array.isArray(variables))
        throw Error('Insomnia GraphQL variables must be an object');
      r.protocol = 'graphql';
      r.method = 'POST';
      r.body = payload.query;
      r.variables = JSON.stringify(variables, null, 2);
      if (payload.operationName !== undefined) {
        if (typeof payload.operationName !== 'string')
          throw Error('Insomnia operation name must be text');
        r.operationName = payload.operationName;
      }
    } else if (
      mime &&
      r.bodyMode !== 'multipart' &&
      !r.headers.some((h) => h.enabled && h.key.toLowerCase() === 'content-type')
    )
      r.headers.push({ ...pair(), key: 'Content-Type', value: String(mime) });
    for (const row of [...r.headers, ...r.params]) if (sensitive(row.key)) row.secret = true;
    r.notes =
      'Imported Insomnia request. Text/JSON,GraphQL envelope and URL-encoded/text multipart form bodies supported. Form field order,duplicates and disabled state preserved;external file parts,part MIME/custom body-row semantics rejected. Literal Basic/Bearer/header API-key helpers flatten nearest enabled folder inheritance;typed none blocks inheritance,disabled helpers fall through. No credential retrieval;matching auth headers conflict. Flat v4/v5 base/sub-environment scalars and plain variable references are copied. Scripts, expression tags, nested/folder/private environments, workspace/custom authentication, cookies, request settings and external files need manual migration. Review destination, variables, settings and credentials.';
    requests.push(r);
  }
  if (!requests.length && !doc.resources.some((r: any) => r._type === 'environment'))
    throw Error('No supported Insomnia HTTP requests or environments');
  return convertInsomniaTemplates(
    applyInsomniaV4Environments(
      doc.resources,
      workspace('Insomnia import', requests),
      requestOrigins,
    ),
  );
}
/** Data parser only. Unsupported scripts/auth/body modes are rejected, never evaluated. */
export function fromBru(text: string, name = 'Bruno request', folder = 'Bruno import'): Workspace {
  if (text.length > MAX) throw Error('Bruno file too large');
  if (/^\s*(script|tests|auth:oauth2|body:multipart-form|body:file)/m.test(text))
    throw Error(
      'Bruno scripts, tests, OAuth and external file/multipart blocks require manual migration; no partial silent import.',
    );
  const blocks = new Map<string, string>();
  const matcher = /^([\w:-]+)\s*\{\s*\n([\s\S]*?)^\}\s*$/gm;
  for (const m of text.matchAll(matcher)) blocks.set(m[1], m[2]);
  const methods = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];
  const method = methods.find((m) => blocks.has(m));
  if (!method) throw Error('No supported Bruno request block');
  const fields = (block: string) =>
    [...block.split('\n')]
      .filter((x) => x.trim() && !x.trim().startsWith('//'))
      .map((line) => {
        const at = line.indexOf(':');
        if (at < 1) throw Error('Invalid Bruno field');
        return [line.slice(0, at).trim(), line.slice(at + 1).trim()] as const;
      });
  const info = Object.fromEntries(fields(blocks.get('meta') || '')),
    main = Object.fromEntries(fields(blocks.get(method) || ''));
  if (
    [...blocks.keys()].some(
      (k) =>
        !['meta', method, 'headers', 'params:query', 'body:json', 'body:text', 'docs'].includes(k),
    )
  )
    throw Error('Unsupported Bruno block; migrate explicitly instead of dropping it.');
  if (main.auth && main.auth !== 'none')
    throw Error('Bruno inherited/authenticated request needs manual credential review');
  const r = blankRequest(normalizeCollection(folder));
  r.name = info.name || name;
  r.method = method.toUpperCase();
  r.url = main.url || '';
  if (!r.url) throw Error('Bruno URL missing');
  for (const [block, key] of [
    ['headers', 'headers'],
    ['params:query', 'params'],
  ] as const)
    r[key] = fields(blocks.get(block) || '').map(([key, value]) => ({
      ...pair(),
      key: key.replace(/^~/, ''),
      value,
      enabled: !key.startsWith('~'),
    }));
  r.body = blocks.get('body:json') || blocks.get('body:text') || '';
  r.notes =
    'Imported Bruno request data. No scripts were executed. Review environment variables, destination and credentials.';
  return workspace('Bruno import', [r]);
}
export function fromPostmanEnvironment(raw: any): Workspace {
  if (
    !raw ||
    raw._postman_variable_scope !== 'environment' ||
    !Array.isArray(raw.values) ||
    raw.values.length > 1000
  )
    throw Error('Expected bounded Postman environment');
  const seen = new Set<string>();
  const values = raw.values.map((v: any) => {
    if (
      !v ||
      typeof v.key !== 'string' ||
      !v.key.trim() ||
      v.key.length > 492 ||
      seen.has(v.key) ||
      (v.value !== null &&
        !['string', 'number', 'boolean', 'undefined'].includes(typeof v.value)) ||
      (typeof v.value === 'number' && !Number.isFinite(v.value)) ||
      (v.enabled !== undefined && typeof v.enabled !== 'boolean')
    )
      throw Error('Environment needs unique names and scalar values');
    seen.add(v.key);
    const value = v.value == null ? '' : String(v.value);
    if (value.length > 65536) throw Error('Environment value too long');
    return {
      ...pair(),
      key: v.key,
      value,
      enabled: v.enabled !== false,
      secret: v.type === 'secret' || sensitive(v.key),
    };
  });
  const id = crypto.randomUUID();
  return {
    ...workspace(String(raw.name || 'Imported environment'), []),
    environments: [{ id, name: String(raw.name || 'Imported environment').slice(0, 100), values }],
    selectedEnvironment: id,
  };
}
export function identifySource(text: string, name = '') {
  if (/^curl(?:\s|$)/.test(text.trimStart())) return 'curl';
  if (/\.bru$/i.test(name)) return 'bruno';
  return identifyDocument(structured(text));
}

function identifyDocument(doc: unknown) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc))
    throw Error('Expected a collection object or a cURL command.');
  const raw = doc as Record<string, unknown>;
  if (raw.log && typeof raw.log === 'object' && 'version' in raw.log) return 'har';
  if (raw.version === 1 && Array.isArray(raw.requests)) return 'intend';
  if (raw.openapi || raw.swagger) return 'openapi';
  if (raw.resources || ['collection.insomnia.rest/5.0', 'environment.insomnia.rest/5.0'].includes(String(raw.type)))
    return 'insomnia';
  if (raw._postman_variable_scope === 'environment' || raw.info && typeof raw.info === 'object'
    && 'schema' in raw.info && String(raw.info.schema).includes('schema.getpostman.com/json/collection/v2'))
    return 'postman';
  throw Error('Collection format not recognized. Choose a supported export or paste a cURL command.');
}

export function parseSource(text: string, name: string): Workspace {
  if (name.toLowerCase().endsWith('.har')) return fromHar(text);
  if (name.toLowerCase().endsWith('.bru'))
    return fromBru(
      text,
      name.replace(/\.bru$/i, ''),
      name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : 'Bruno import',
    );
  const raw = structured(text) as Record<string, unknown>;
  const format = identifyDocument(raw);
  const json = JSON.stringify(raw);
  if (format === 'har') return fromHar(json);
  if (format === 'intend') return parseWorkspace(json);
  if (format === 'openapi') return fromOpenApi(json);
  if (format === 'insomnia') return fromInsomnia(json);
  if (raw._postman_variable_scope === 'environment') return fromPostmanEnvironment(raw);
  return fromPostman(json);
}
export function batchSources(sources: { name: string; text: string }[]): ImportResult {
  if (sources.length > 1000 || sources.reduce((n, s) => n + s.text.length, 0) > MAX)
    throw Error('Batch exceeds 1,000 files or 20 MB');
  const out = workspace('Imported collection', []),
    warnings: string[] = [],
    names: string[] = [];
  out.environments = [];
  for (const s of sources) {
    const lower = s.name.toLowerCase();
    if (
      /(^|\/)(bruno|collection|folder)\.json$/.test(lower) &&
      !/"(?:openapi|swagger|resources|requests|item)"\s*:/.test(s.text)
    ) {
      warnings.push(
        s.name +
          ': collection metadata not interpreted; individual request files carry names/folders.',
      );
      continue;
    }
    const w = parseSource(s.text, s.name);
    parseWorkspace(JSON.stringify(w));
    if (out.requests.length + w.requests.length > 10000)
      throw Error('Batch exceeds 10,000 requests');
    if (w.extensions?.length) {
      if (out.extensions?.length && JSON.stringify(out.extensions) !== JSON.stringify(w.extensions))
        throw Error('Conflicting extension packs across files');
      out.extensions = w.extensions;
    }
    out.extensionPacks = mergeWorkspacePacks(out.extensionPacks || [], w.extensionPacks || []);
    const envIds = new Map<string, string>();
    for (const env of w.environments) {
      const same = out.environments.find(
        (e) =>
          e.name === env.name &&
          (e.color || 'neutral') === (env.color || 'neutral') &&
          JSON.stringify(e.values) === JSON.stringify(env.values),
      );
      const id = same?.id || crypto.randomUUID();
      envIds.set(env.id, id);
      if (!same) out.environments.push({ ...env, id });
    }
    if (!out.selectedEnvironment || !out.environments.some((e) => e.id === out.selectedEnvironment))
      out.selectedEnvironment = envIds.get(w.selectedEnvironment) || out.environments[0]?.id || '';
    for (const r of w.requests)
      out.requests.push({
        ...r,
        id: crypto.randomUUID(),
        environmentId: envIds.get(r.environmentId || w.selectedEnvironment),
      });
    names.push(s.name);
  }
  if (!names.length || !out.environments.length)
    throw Error('No supported requests or environments in batch');
  if (out.environments.length > 100) throw Error('Batch exceeds 100 environments');
  parseWorkspace(JSON.stringify(out));
  return { workspace: out, warnings, sources: names };
}
export function zipSources(data: Uint8Array): ImportResult {
  if (data.length > MAX) throw Error('Archive exceeds 20 MB');
  let expanded = 0,
    count = 0;
  const files = unzipSync(data, {
    filter: (file) => {
      if (
        file.name.startsWith('/') ||
        file.name.includes('\\') ||
        file.name.split('/').some((p) => p === '..' || p === '.')
      )
        throw Error('Unsafe archive path');
      if (file.name.endsWith('/')) return false;
      if (++count > 1000 || file.originalSize > MAX || (expanded += file.originalSize) > MAX)
        throw Error('Archive expands beyond 1,000 files or 20 MB');
      return /\.(json|ya?ml|bru|har)$/i.test(file.name);
    },
  });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  return batchSources(
    Object.entries(files).map(([name, bytes]) => ({ name, text: decoder.decode(bytes) })),
  );
}
