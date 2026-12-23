import { Workspace, Run } from '../types';
import { collectionContains, normalizeCollection } from './collections';
export type ContractOutcome = { state: string; body: string; headers: string };
export type RunnerRow = {
  contract?: ContractOutcome;
  requestId: string;
  name: string;
  state: string;
  status: number;
  elapsedMs: number;
  bytes: number;
  passed: number;
  total: number;
  dataRow?: number;
  repeat?: number;
  runId?: string;
  skipReason?: string;
  condition?: RunnerCondition;
  failures?: {
    target: string;
    operator: string;
    state: string;
    issues: { path: string; code: string }[];
  }[];
};
export function collectionEdit(
  w: Workspace,
  source: string,
  operation: 'rename' | 'delete',
  target: string,
  active: Set<string>,
): Workspace {
  const members = w.requests.filter((r) => collectionContains(source, r.collection));
  if (!members.length) throw Error('Collection no longer exists.');
  if (members.some((r) => active.has(r.id)))
    throw Error('Stop active requests or wait for pending starts before changing this collection.');
  if (operation === 'delete')
    return { ...w, requests: w.requests.filter((r) => !collectionContains(source, r.collection)) };
  target = normalizeCollection(target);
  if (!target || target.length > 1200)
    throw Error(
      'Use up to 12 folder names, at most 100 characters each and 1,200 characters total.',
    );
  if (target !== source && collectionContains(source, target))
    throw Error('A folder cannot be moved inside itself.');
  if (
    target !== source &&
    w.requests.some(
      (r) => collectionContains(target, r.collection) && !collectionContains(source, r.collection),
    )
  )
    throw Error('That collection already exists. Move requests individually to merge collections.');
  const renamed = new Map<string, string>();
  for (const r of members) {
    const path = target + r.collection.slice(source.length);
    normalizeCollection(path);
    if (path.length > 1200)
      throw Error('Renamed child folder exceeds 1,200 characters. No folders changed.');
    renamed.set(r.id, path);
  }
  return {
    ...w,
    requests: w.requests.map((r) =>
      renamed.has(r.id) ? { ...r, collection: renamed.get(r.id)! } : r,
    ),
  };
}
export function runnerRow(name: string, r: Run): RunnerRow {
  return {
    runId: r.id,
    requestId: r.requestId,
    name,
    state: r.state,
    status: r.status,
    elapsedMs: r.elapsedMs,
    bytes: r.bytes,
    passed: r.tests.filter((t) => t.passed).length,
    total: r.tests.length,
    failures: r.tests
      .filter((t) => !t.passed)
      .slice(0, 20)
      .map((t) => ({
        target: t.target.slice(0, 200),
        operator: t.operator,
        state: t.assertionResult?.state || t.schemaResult?.state || 'failed',
        issues: [
          ...(t.assertionResult ? [{ path: '$', code: t.assertionResult.code }] : []),
          ...(t.schemaResult?.issues || []),
          ...(t.schemaResult?.unsupported || []),
        ]
          .slice(0, 10)
          .map((i) => ({ path: i.path.slice(0, 200), code: i.code.slice(0, 200) })),
      })),
  };
}
export function runFailed(r: Run): boolean {
  return (
    r.state !== 'complete' || r.status === 0 || r.status >= 400 || r.tests.some((t) => !t.passed)
  );
}
export function displayBody(body: string, mode: 'pretty' | 'raw'): string {
  if (mode === 'raw') return body;
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}
export function occurrences(body: string, query: string): number {
  if (!query) return 0;
  let count = 0,
    at = 0;
  const text = body.toLowerCase(),
    needle = query.toLowerCase();
  while ((at = text.indexOf(needle, at)) !== -1) {
    count++;
    at += needle.length;
  }
  return count;
}
export function runnerReport(rows: RunnerRow[], complete: boolean, stopped: boolean) {
  return {
    format: 'intend-run-report-v1',
    complete,
    stopped,
    requests: rows,
    summary: {
      completed: rows.filter((r) => r.state !== 'skipped').length,
      skipped: rows.filter((r) => r.state === 'skipped').length,
      failed: rows
        .filter((r) => r.state !== 'skipped')
        .filter(
          (r) =>
            r.state !== 'complete' ||
            r.status === 0 ||
            r.status >= 400 ||
            r.passed < r.total ||
            (!!r.contract && r.contract.state !== 'passed'),
        ).length,
    },
    privacy:
      'No request URLs, headers, credentials, response bodies or captured values included. Request names can still be private.',
  };
}

export function runnerSelection(w: Workspace, ids: string[]): Workspace['requests'] {
  if (!ids.length || ids.length > 100 || new Set(ids).size !== ids.length)
    throw Error('Select1..100 distinct requests.');
  return ids.map((id) => {
    const r = w.requests.find((r) => r.id === id);
    if (!r || !['http', 'graphql'].includes(r.protocol))
      throw Error('A selected request is missing or not HTTP/GraphQL. Review selection again.');
    return r;
  });
}

export function runnerBudget(
  requests: number,
  rows: number,
  repeats: number,
  delayMs: number,
): number {
  if (
    !Number.isInteger(repeats) ||
    repeats < 1 ||
    repeats > 20 ||
    !Number.isInteger(delayMs) ||
    delayMs < 0 ||
    delayMs > 10000
  )
    throw Error('Repeats1..20; delay0..10000ms.');
  const count = requests * rows * repeats;
  if (!Number.isSafeInteger(count) || count < 1 || count > 500)
    throw Error('Runner maximum500 sends including every repeat and data row.');
  return count;
}

export type RunnerCondition = 'always' | 'previous-passed' | 'previous-failed';
export function runnerCondition(condition: RunnerCondition, previous: Run | null): boolean {
  if (!['always', 'previous-passed', 'previous-failed'].includes(condition))
    throw Error('Unsupported runner condition');
  return (
    condition === 'always' ||
    (previous !== null &&
      (condition === 'previous-failed' ? runFailed(previous) : !runFailed(previous)))
  );
}

export type RunnerPlan = {
  version: 1;
  steps: { requestId: string; condition: RunnerCondition }[];
  repeats: number;
  delayMs: number;
  stopOnFailure: boolean;
};
export function validateRunnerPlan(value: unknown, w: Workspace): RunnerPlan {
  const p = value as RunnerPlan;
  if (
    !p ||
    Object.keys(p).sort().join(',') !== 'delayMs,repeats,steps,stopOnFailure,version' ||
    p.version !== 1 ||
    typeof p.stopOnFailure !== 'boolean' ||
    !Array.isArray(p.steps)
  )
    throw Error('Invalid runner plan');
  for (const step of p.steps) {
    if (
      !step ||
      Object.keys(step).sort().join(',') !== 'condition,requestId' ||
      typeof step.requestId !== 'string'
    )
      throw Error('Invalid plan step');
    runnerCondition(step.condition, null);
  }
  runnerSelection(
    w,
    p.steps.map((s) => s.requestId),
  );
  runnerBudget(p.steps.length, 1, p.repeats, p.delayMs);
  return structuredClone(p);
}
