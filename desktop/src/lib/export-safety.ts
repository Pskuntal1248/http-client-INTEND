import { parseWorkspace } from '../types';
export type ExportFinding = { path: string; codes: string[] };
export type ExportSafety = {
  state: 'checked-subset' | 'limited';
  findings: ExportFinding[];
  stringsChecked: number;
  nodesChecked: number;
  bytesChecked: number;
  limits: string[];
};
const pointer = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');
const candidateName =
  /^(?:password|passwd|pwd|secret|client_secret|api[_-]?key|access[_-]?token|refresh[_-]?token|authorization|cookie|private[_-]?key|session[_-]?(?:id|token)|credential|ssn|social[_-]?security[_-]?(?:number)?|credit[_-]?card|card[_-]?number|cvv|cvc|dob|date[_-]?of[_-]?birth)$/i;
/** Value-free findings. All data stays in the export copy; no network or storage. */
export function scanExport(text: string): ExportSafety {
  if (new TextEncoder().encode(text).length > 20 * 1024 * 1024) throw Error('Export exceeds20MB');
  const root: unknown = JSON.parse(text);
  parseWorkspace(text);
  const findings: ExportFinding[] = [];
  let nodes = 0,
    strings = 0,
    bytes = 0,
    limited = false;
  function visit(v: unknown, path: string, key: string, depth: number, named = false) {
    if (nodes >= 20000 || depth > 32) {
      limited = true;
      return;
    }
    nodes++;
    if (typeof v === 'string') {
      if (strings >= 10000) {
        limited = true;
        return;
      }
      const size = new TextEncoder().encode(v).length;
      if (size > 65536 || bytes + size > 1048576) {
        limited = true;
        return;
      }
      strings++;
      bytes += size;
      const codes = new Set<string>();
      if (v && (named || candidateName.test(key))) codes.add('CREDENTIAL_OR_SENSITIVE_FIELD');
      if (/-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/.test(v))
        codes.add('PRIVATE_KEY_MARKER');
      if (
        /\beyJ[A-Za-z0-9_-]{5,2048}\.[A-Za-z0-9_-]{2,4096}\.[A-Za-z0-9_-]{2,4096}(?![A-Za-z0-9_-])/.test(
          v,
        )
      )
        codes.add('JWT_SHAPE');
      if (/\bAKIA[A-Z0-9]{16}\b/.test(v)) codes.add('ACCESS_KEY_SHAPE');
      if (/^Bearer\s+\S+/i.test(v)) codes.add('BEARER_SHAPE');
      if (['url', 'tokenUrl', 'proxyUrl'].includes(key) && v)
        try {
          const u = new URL(v);
          if (u.username || u.password) codes.add('URL_USERINFO');
          if (u.search) codes.add('URL_QUERY_REVIEW');
        } catch {
          codes.add('UNRESOLVED_URL_REVIEW');
        }
      if (codes.size) {
        if (findings.length < 200) findings.push({ path, codes: [...codes].sort() });
        else limited = true;
      }
      return;
    }
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        if (nodes >= 20000) {
          limited = true;
          break;
        }
        visit(v[i], path + '/' + i, String(i), depth + 1);
      }
    } else if (v && typeof v === 'object') {
      const obj = v as Record<string, unknown>,
        rowSecret =
          obj.secret === true || (typeof obj.key === 'string' && candidateName.test(obj.key));
      for (const [k, x] of Object.entries(obj)) {
        if (nodes >= 20000) {
          limited = true;
          break;
        }
        visit(x, path + '/' + pointer(k), k, depth + 1, k === 'value' && rowSecret);
      }
    }
  }
  visit(root, '', '', 0);
  return {
    state: limited ? 'limited' : 'checked-subset',
    findings,
    stringsChecked: strings,
    nodesChecked: nodes,
    bytesChecked: bytes,
    limits: [
      'Heuristics only, not privacy clearance. Ordinary paths, names, IDs, notes, assertion values and free text can still be private.',
      'No decoding, archives, binary inspection, entropy checks, live credential verification or complete PII detection. Encoded/binary values are opaque.',
      'At most 20 MB valid export, 20,000 nodes, 10,000 strings, depth 32, 64 KiB/string, 1 MiB inspected string bytes and 200 findings. Limits can omit candidates.',
      'Raw responses and session credentials excluded by initial portable export, not discovered by this scan. Edits and included saved folder values can reintroduce private data.',
    ],
  };
}
export function replaceExportFinding(text: string, path: string): string {
  const scan = scanExport(text);
  if (!scan.findings.some((f) => f.path === path))
    throw Error('Finding is no longer in this exact export copy');
  const root = JSON.parse(text);
  const parts = path
    .slice(1)
    .split('/')
    .map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  let parent = root;
  for (const part of parts.slice(0, -1)) {
    if (!parent || typeof parent !== 'object' || !Object.hasOwn(parent, part))
      throw Error('Finding path changed');
    parent = parent[part];
  }
  const last = parts.at(-1)!;
  if (!parent || !Object.hasOwn(parent, last) || typeof parent[last] !== 'string')
    throw Error('Only exact candidate string replacement supported');
  parent[last] = '';
  const updated = JSON.stringify(root, null, 2);
  parseWorkspace(updated);
  return updated;
}
