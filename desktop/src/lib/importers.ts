import { postmanForm } from './postman-form';
import { postmanAuth } from './import-auth';
import { localObject } from './openapi-local';
import { ApiRequest, Workspace, blankRequest, emptyWorkspace, pair, sensitive } from '../types';
/** Parses data only. Shell expansions, pipes, file reads and scripts are never evaluated. */
export function fromCurl(source: string): ApiRequest {
  if (source.length > 1024 * 1024) throw Error('cURL command too large');
  const tokens: string[] = [];
  let current = '',
    quote = '',
    escaped = false,
    started = false;
  for (const char of source.trim()) {
    if (escaped) {
      current += char;
      started = true;
      escaped = false;
      continue;
    }
    if (char === '\\' && quote !== "'") {
      escaped = true;
      started = true;
      continue;
    }
    if (quote) {
      if (char === quote) quote = '';
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      started = true;
      continue;
    }
    if (/\s/.test(char)) {
      if (started) {
        tokens.push(current);
        current = '';
        started = false;
      }
      continue;
    }
    if (['|', ';', '`', '<', '>'].includes(char) || char === '$')
      throw Error('Shell operators and expansions are not supported');
    current += char;
    started = true;
  }
  if (quote || escaped) throw Error('Unclosed quote or escape');
  if (started) tokens.push(current);
  if (tokens.shift() !== 'curl') throw Error('Paste a cURL command beginning with curl');
  const r = blankRequest('Imported cURL');
  r.name = 'Imported cURL';
  let url = '';
  let explicit = false;
  let dataMode: '' | 'form' | 'json' = '',
    dataPresent = false;
  const next = (i: number) => {
    if (i + 1 >= tokens.length) throw Error(`Missing value for ${tokens[i]}`);
    return tokens[i + 1];
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '-X' || t === '--request') {
      r.method = next(i++).toUpperCase();
      explicit = true;
    } else if (t === '-H' || t === '--header') {
      const text = next(i++),
        colon = text.indexOf(':');
      if (colon < 1) throw Error('Header needs Key: Value');
      r.headers.push({
        ...pair(),
        key: text.slice(0, colon).trim(),
        value: text.slice(colon + 1).trim(),
      });
    } else if (
      ['-d', '--data', '--data-raw', '--data-binary', '--data-urlencode', '--json'].includes(t)
    ) {
      let data = next(i++);
      const mode = t === '--json' ? 'json' : 'form';
      if (t === '--data-urlencode') {
        const at = data.indexOf('='),
          file = data.indexOf('@');
        if (file >= 0 && (at < 0 || file < at))
          throw Error('cURL file reads are not supported. Attach the file explicitly.');
        if (data.includes('{{'))
          throw Error(
            'Templated cURL encoded data needs manual migration to preserve encoding after expansion',
          );
        const encode = (value: string) =>
          encodeURIComponent(value).replace(
            /[!'()*]/g,
            (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
          );
        data =
          at < 0
            ? encode(data)
            : at === 0
              ? encode(data.slice(1))
              : data.slice(0, at) + '=' + encode(data.slice(at + 1));
      }
      if (t !== '--data-raw' && data.startsWith('@'))
        throw Error('cURL file reads are not supported. Attach the file explicitly.');
      if (dataMode && dataMode !== mode)
        throw Error('Mixed --json and other data options need manual review');
      r.body += (dataPresent && mode === 'form' ? '&' : '') + data;
      dataMode = mode;
      dataPresent = true;
      if (!explicit) r.method = 'POST';
    } else if (t === '--url') {
      url = next(i++);
    } else if (t === '-I' || t === '--head') {
      r.method = 'HEAD';
      explicit = true;
    } else if (t === '--compressed') {
    } else if (t.startsWith('-'))
      throw Error(`Unsupported cURL option: ${t}. No command was executed.`);
    else {
      if (url) throw Error('Only one URL is supported');
      url = t;
    }
  }
  if (dataPresent) {
    if (!r.headers.some((h) => h.key.toLowerCase() === 'content-type'))
      r.headers.push({
        ...pair(),
        key: 'Content-Type',
        value: dataMode === 'json' ? 'application/json' : 'application/x-www-form-urlencoded',
      });
    if (dataMode === 'json' && !r.headers.some((h) => h.key.toLowerCase() === 'accept'))
      r.headers.push({ ...pair(), key: 'Accept', value: 'application/json' });
  }
  if (!url) throw Error('Missing URL');
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password)
    throw Error('Use an HTTP(S) URL without embedded credentials');
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(r.method))
    throw Error('Unsupported method');
  r.url = url;
  return r;
}
export function fromOpenApi(text: string): Workspace {
  const doc = JSON.parse(text);
  if (
    !((typeof doc.openapi === 'string' && doc.openapi.startsWith('3.')) || doc.swagger === '2.0') ||
    !doc.paths ||
    typeof doc.paths !== 'object'
  )
    throw Error(
      'Expected OpenAPI 3.x or Swagger 2.0 with paths. External $ref resolution is not supported.',
    );
  const resolve = (value: any) => localObject(doc, value);
  const serverBase = (servers: any) => {
    const server = Array.isArray(servers) ? servers[0] : undefined;
    if (!server) return undefined;
    if (typeof server.url !== 'string') throw Error('OpenAPI server URL must be text');
    return server.url.replace(/\{([^}]+)\}/g, (_: string, name: string) => {
      const value = server.variables?.[name]?.default;
      if (typeof value !== 'string')
        throw Error('OpenAPI server variable needs a text default: ' + name);
      return value;
    });
  };
  const exampleValue = (raw: any) => {
    const value = resolve(raw);
    if (value?.example !== undefined) return value.example;
    const entries = value?.examples;
    if (entries && typeof entries === 'object')
      for (const raw of Object.values(entries)) {
        const example =
          raw &&
          typeof raw === 'object' &&
          (raw as any).$ref &&
          !String((raw as any).$ref).startsWith('#/')
            ? undefined
            : resolve(raw);
        if (example && typeof example === 'object' && Object.hasOwn(example, 'value'))
          return example.value;
      }
    return undefined;
  };
  const base =
    serverBase(doc.servers) ||
    (doc.swagger === '2.0' && doc.host
      ? `${doc.schemes?.[0] || 'https'}://${doc.host}${doc.basePath || ''}`
      : '{{BASE_URL}}');
  const requests: ApiRequest[] = [];
  for (const [path, rawItem] of Object.entries(doc.paths as Record<string, any>)) {
    const item = resolve(rawItem);
    if (!item || typeof item !== 'object') continue;
    for (const [method, value] of Object.entries(item)) {
      if (
        !['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(method) ||
        !value ||
        typeof value !== 'object'
      )
        continue;
      const operation = value as Record<string, any>;
      const r = blankRequest(String(doc.info?.title || 'OpenAPI import'));
      r.name = String(
        operation.summary || operation.operationId || `${method.toUpperCase()} ${path}`,
      );
      r.method = method.toUpperCase();
      r.url = `${String(serverBase(operation.servers) || serverBase(item.servers) || base).replace(/\/$/, '')}${path.replace(/\{([^}]+)\}/g, '{{$1}}')}`;
      const parameters = new Map<string, any>();
      for (const p of [
        ...(Array.isArray(item.parameters) ? item.parameters : []),
        ...(Array.isArray(operation.parameters) ? operation.parameters : []),
      ]) {
        const parameter = resolve(p);
        if (parameter && typeof parameter === 'object')
          parameters.set(`${parameter.in}:${parameter.name}`, parameter);
      }
      for (const p of parameters.values()) {
        if (!['query', 'header'].includes(p.in)) continue;
        const example =
          exampleValue(p) ?? resolve(p.schema)?.example ?? p.default ?? resolve(p.schema)?.default;
        const row = {
          ...pair(),
          key: String(p.name),
          value:
            example === undefined
              ? ''
              : typeof example === 'object'
                ? JSON.stringify(example)
                : String(example),
          enabled: example !== undefined,
        };
        (p.in === 'query' ? r.params : r.headers).push(row);
      }
      const content = resolve(operation.requestBody)?.content;
      const jsonBody = content?.['application/json'];
      const jsonExample = exampleValue(jsonBody);
      if (jsonExample !== undefined) {
        r.body = JSON.stringify(jsonExample, null, 2);
        r.headers.push({ ...pair(), key: 'Content-Type', value: 'application/json' });
      } else {
        const body = [...parameters.values()].find((p) => p.in === 'body');
        if (resolve(body?.schema)?.example !== undefined) {
          r.body = JSON.stringify(resolve(body.schema).example, null, 2);
          r.headers.push({ ...pair(), key: 'Content-Type', value: 'application/json' });
        }
      }
      r.notes =
        'Imported OpenAPI/Swagger operation. First inline query/header/body examples and server-variable defaults are included, missing values are disabled. Review server, path variables, security and body schema before sending. Selected local reference chains are resolved without network access. Authentication, external references and schema generation need manual review.';
      requests.push(r);
      if (requests.length > 10000) throw Error('Import exceeds 10,000 requests');
    }
  }
  if (!requests.length) throw Error('No supported operations found');
  return {
    ...structuredClone(emptyWorkspace),
    name: String(doc.info?.title || 'OpenAPI import'),
    requests,
  };
}
export function fromPostman(text: string): Workspace {
  const doc = JSON.parse(text);
  if (
    !doc.info?.schema?.includes('schema.getpostman.com/json/collection/v2') ||
    !Array.isArray(doc.item)
  )
    throw Error('Expected a Postman v2.x collection');
  const requests: ApiRequest[] = [];
  const visit = (
    items: unknown[],
    folder: string,
    depth = 0,
    inheritedAuth: unknown = doc.auth,
  ) => {
    if (depth > 12) throw Error('Postman folder nesting exceeds 12 levels');
    for (const raw of items) {
      const item = raw as Record<string, any>;
      if (Array.isArray(item.item)) {
        visit(
          item.item,
          folder + '/' + String(item.name || 'Folder'),
          depth + 1,
          item.auth ?? inheritedAuth,
        );
        continue;
      }
      if (!item.request) continue;
      const source =
        typeof item.request === 'string' ? { method: 'GET', url: item.request } : item.request;
      const r = blankRequest(folder);
      r.name = String(item.name || 'Imported request');
      r.method = String(source.method || 'GET');
      r.url = typeof source.url === 'string' ? source.url : String(source.url?.raw || '');
      if (!r.url) continue;
      if (source.url && typeof source.url === 'object' && source.url.query !== undefined) {
        if (!Array.isArray(source.url.query) || source.url.query.length > 1000)
          throw Error('Postman query needs at most 1,000 text rows');
        r.url = r.url.split('?')[0];
        r.params = source.url.query.map((row: any) => {
          if (
            !row ||
            (row.key !== null && typeof row.key !== 'string') ||
            (row.value != null && typeof row.value !== 'string')
          )
            throw Error('Postman query fields must be text');
          if (!row.disabled && (!row.key || row.key.includes('{{')))
            throw Error(
              'Postman query keys must be nonempty literal text; variable keys need manual migration',
            );
          return {
            ...pair(),
            key: row.key ?? '',
            value: row.value ?? '',
            enabled: !row.disabled,
            secret: sensitive(row.key ?? ''),
          };
        });
      }
      postmanAuth(r, source.auth ?? inheritedAuth);
      r.headers = (source.header || []).map((h: any) => ({
        ...pair(),
        key: String(h.key),
        value: String(h.value || ''),
        enabled: !h.disabled,
      }));
      if (
        r.auth.kind !== 'none' &&
        r.headers.some(
          (h) =>
            h.enabled &&
            h.key.toLowerCase() ===
              (r.auth.kind === 'apiKey' ? r.auth.headerName!.toLowerCase() : 'authorization'),
        )
      )
        throw Error(
          'Postman authentication helper conflicts with an explicit header. Review manually; no partial import.',
        );
      const body = source.body;
      if (body?.disabled !== undefined && typeof body.disabled !== 'boolean')
        throw Error('Invalid Postman body disabled state');
      if (body && !body.disabled) {
        if (body.mode === 'raw') {
          r.body = String(body.raw || '');
          if (
            body.options?.raw?.language === 'json' &&
            !r.headers.some((h) => h.key.toLowerCase() === 'content-type' && h.enabled)
          )
            r.headers.push({ ...pair(), key: 'Content-Type', value: 'application/json' });
        } else if (['urlencoded', 'formdata'].includes(body.mode)) postmanForm(r, body);
        else if (body.mode === 'graphql') {
          if (!body.graphql || typeof body.graphql.query !== 'string')
            throw Error('Postman GraphQL query must be text');
          const variables = body.graphql.variables ?? '{}';
          if (typeof variables !== 'string')
            throw Error('Postman GraphQL variables must be JSON text');
          let parsed;
          try {
            parsed = JSON.parse(variables.trim() || '{}');
          } catch {
            throw Error('Postman GraphQL variables must be valid JSON');
          }
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
            throw Error('Postman GraphQL variables must be a JSON object');
          r.protocol = 'graphql';
          r.method = 'POST';
          r.body = body.graphql.query;
          r.variables = JSON.stringify(parsed, null, 2);
          if (body.graphql.operationName !== undefined) {
            if (typeof body.graphql.operationName !== 'string')
              throw Error('Postman GraphQL operation name must be text');
            r.operationName = body.graphql.operationName;
          }
        } else if (body.mode)
          throw Error(
            'Postman ' + body.mode + ' body needs manual migration. No partial import was applied.',
          );
      }
      r.notes =
        'Imported from Postman. Raw, structured URL-encoded/text multipart and GraphQL bodies supported; disabled bodies omitted. Form order,duplicates and disabled rows preserved. Simple identifier templates expand at send through INTEND environment,not Postman scripts/dynamic variables. Files,part MIME overrides,mixed form options and framing conflicts refused. Structured query rows preserve disabled/repeated values. Collection variables are copied into an imported environment. Literal Basic/Bearer/header API-key helpers inherit through collection/folders, with explicit noauth overrides. Unsupported helpers/templates refuse the import. Credentials remain session-only on save. Scripts, cookies and external files are not imported or executed. Review destination, headers and credentials before sending.';
      if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(r.method))
        continue;
      requests.push(r);
      if (requests.length > 10000) throw Error('Import exceeds 10,000 requests');
    }
  };
  visit(doc.item, String(doc.info.name || 'Postman import'));
  if (!requests.length) throw Error('No supported HTTP requests found');
  const result = {
    ...structuredClone(emptyWorkspace),
    name: String(doc.info.name || 'Postman import'),
    requests,
  };
  if (doc.variable !== undefined) {
    if (!Array.isArray(doc.variable) || doc.variable.length > 1000)
      throw Error('Invalid or oversized Postman collection variables');
    const seen = new Set<string>();
    result.environments[0].name = result.name + ' variables';
    result.environments[0].values = doc.variable.map((v: any) => {
      if (
        !v ||
        typeof v.key !== 'string' ||
        !v.key ||
        v.key.length > 492 ||
        seen.has(v.key) ||
        (!['string', 'number', 'boolean', 'undefined'].includes(typeof v.value) && v.value !== null)
      )
        throw Error('Postman collection variables need unique names and scalar values');
      seen.add(v.key);
      const value = v.value == null ? '' : String(v.value);
      if (value.length > 65536) throw Error('Postman variable exceeds 65,536 characters');
      return {
        ...pair(),
        key: v.key,
        value,
        enabled: !v.disabled,
        secret: v.type === 'secret' || sensitive(v.key),
      };
    });
  }
  return result;
}
