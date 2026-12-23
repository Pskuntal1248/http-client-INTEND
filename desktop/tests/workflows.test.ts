import { it, expect } from 'vitest';
import { blankRequest, emptyWorkspace, Run } from '../src/types';
import {
  collectionEdit,
  displayBody,
  occurrences,
  runFailed,
  runnerReport,
  runnerRow,
} from '../src/lib/workflows';
it('renames every collection member without overwriting another collection', () => {
  const a = blankRequest('A'),
    b = blankRequest('A'),
    c = blankRequest('C');
  const w = { ...emptyWorkspace, requests: [a, b, c] };
  expect(
    collectionEdit(w, 'A', 'rename', 'B', new Set()).requests.map((r) => r.collection),
  ).toEqual(['B', 'B', 'C']);
  expect(() => collectionEdit(w, 'A', 'rename', 'C', new Set())).toThrow('already exists');
  expect(w.requests[0].collection).toBe('A');
});
it('collection delete and rename refuse active or pending member requests', () => {
  const a = blankRequest('A'),
    w = { ...emptyWorkspace, requests: [a] };
  for (const op of ['delete', 'rename'] as const)
    expect(() => collectionEdit(w, 'A', op, 'B', new Set([a.id]))).toThrow('Stop active');
  expect(collectionEdit(w, 'A', 'delete', '', new Set()).requests).toEqual([]);
});
it('formats JSON without altering raw source, searches case-insensitively', () => {
  const raw = '{"a":1}';
  expect(displayBody(raw, 'pretty')).toContain('\n');
  expect(displayBody(raw, 'raw')).toBe(raw);
  expect(displayBody('not json', 'pretty')).toBe('not json');
  expect(occurrences('ABC abc abC', 'abc')).toBe(3);
  expect(occurrences('abc', '')).toBe(0);
});
it('runner failure policy includes network, HTTP and assertion failures', () => {
  const r = {
    id: 'r',
    requestId: 'q',
    state: 'complete',
    status: 200,
    headers: [],
    body: 'PRIVATE',
    elapsedMs: 4,
    bytes: 7,
    events: [],
    error: '',
    tests: [],
  } as Run;
  expect(runFailed(r)).toBe(false);
  expect(runFailed({ ...r, status: 500 })).toBe(true);
  expect(runFailed({ ...r, state: 'error' })).toBe(true);
  expect(
    runFailed({
      ...r,
      tests: [{ target: 'status', operator: 'equals', expected: '201', passed: false }],
    }),
  ).toBe(true);
  const report = JSON.stringify(runnerReport([runnerRow('User reviewed name', r)], true, false));
  expect(report).not.toContain('PRIVATE');
  expect(report).not.toContain('"body"');
  expect(report).toContain('User reviewed name');
});
it('refuses subtree rename when any resulting child path exceeds supported limits', () => {
  const long = Array.from({ length: 10 }, (_, i) => String(i) + 'x'.repeat(99)).join('/'),
    child = blankRequest('A/' + Array.from({ length: 3 }, (_, i) => 'child' + i).join('/')),
    w = { ...emptyWorkspace, requests: [child] };
  expect(() => collectionEdit(w, 'A', 'rename', long, new Set())).toThrow();
  expect(w.requests[0].collection).toBe(child.collection);
  const nested = blankRequest('A/' + Array.from({ length: 11 }, () => 'y'.repeat(100)).join('/'));
  expect(() =>
    collectionEdit({ ...w, requests: [nested] }, 'A', 'rename', 'z'.repeat(100), new Set()),
  ).toThrow();
});
it('contract-incomplete/violated rows count as failed even HTTP200/noassertions', () => {
  const r = {
    id: 'r',
    requestId: 'q',
    state: 'complete',
    status: 200,
    headers: [],
    body: 'PRIVATE',
    elapsedMs: 4,
    bytes: 7,
    events: [],
    error: '',
    tests: [],
  } as Run;
  for (const state of ['incomplete', 'violated']) {
    const report = runnerReport(
      [{ ...runnerRow('fixture', r), contract: { state, body: state, headers: 'passed' } }],
      true,
      false,
    );
    expect(report.summary.failed).toBe(1);
    expect(JSON.stringify(report)).not.toContain('PRIVATE');
  }
  expect(
    runnerReport(
      [
        {
          ...runnerRow('fixture', r),
          contract: { state: 'passed', body: 'passed', headers: 'passed' },
        },
      ],
      true,
      false,
    ).summary.failed,
  ).toBe(0);
});
