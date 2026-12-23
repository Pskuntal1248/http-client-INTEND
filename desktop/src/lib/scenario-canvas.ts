import { ScenarioForm } from './scenario-form';
import type { Workspace, ApiRequest } from '../types';
export type GraphRow = {
  node: string;
  outcome: string;
  repeat: number;
  retry: number;
  status?: number;
  elapsedMs?: number;
  requestId?: string;
  comparison?: string;
  expected?: unknown;
  actual?: unknown;
};
export type GraphResult = {
  state: string;
  rows: GraphRow[];
  attempts: number;
  error?: string;
  nextNode?: string;
};
export function positions(s: ScenarioForm) {
  const result: Record<string, { x: number; y: number }> = {};
  const ordered: typeof s.nodes = [];
  const seen = new Set<string>();
  let next = s.entry;
  while (next && !seen.has(next)) {
    const n = s.nodes.find((n) => n.id === next);
    if (!n) break;
    seen.add(next);
    ordered.push(n);
    next = n.onSuccess;
  }
  ordered.push(...s.nodes.filter((n) => !seen.has(n.id)));
  let column = 0,
    polls = 0,
    stops = 0;
  for (const n of ordered) {
    if (n.type === 'poll') {
      result[n.id] = { x: 715 + (polls % 5) * 690, y: 355 + Math.floor(polls / 5) * 620 };
      polls++;
      column++;
    } else if (n.type === 'stop' && n.stopState === 'failed') {
      result[n.id] = { x: 1040 + (stops % 10) * 310, y: 465 + Math.floor(stops / 10) * 620 };
      stops++;
    } else {
      result[n.id] = { x: 55 + (column % 12) * 330, y: 115 + Math.floor(column / 12) * 620 };
      column++;
    }
  }
  return result;
}

export function requestPreview(r?: ApiRequest) {
  if (!r) return null;
  const clean = structuredClone(r);
  clean.auth.secret = '';
  clean.upload = null;
  for (const rows of [clean.headers, clean.params, clean.form || []])
    for (const p of rows)
      if (p.secret || /token|secret|password|authorization|cookie|api.?key/i.test(p.key))
        p.value = '[hidden]';
  return clean;
}
export function bindingHints(s: ScenarioForm, w: Workspace) {
  const hints: { source: string; target: string; key: string; pointer: string }[] = [];
  for (const target of s.nodes)
    for (const b of target.bindings || [])
      hints.push({ source: b.source, target: target.id, key: b.key, pointer: b.pointer });
  for (const source of s.nodes) {
    const r = w.requests.find((r) => r.id === source.requestId);
    for (const c of r?.captures || [])
      if (c.enabled && c.key)
        for (const target of s.nodes) {
          if (target.id === source.id) continue;
          const t = w.requests.find((r) => r.id === target.requestId);
          const text = t
            ? JSON.stringify({
                headers: t.headers,
                params: t.params,
                body: t.body,
                variables: t.variables,
                form: t.form,
              })
            : '';
          if (text.includes('{{' + c.key + '}}'))
            hints.push({ source: source.id, target: target.id, key: c.key, pointer: c.value });
        }
  }
  return hints;
}
