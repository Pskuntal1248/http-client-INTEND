import { it, expect } from 'vitest';
import { rememberRun, historyGroup, retainResponse } from '../src/lib/run-history';
import { Run } from '../src/types';
it('keeps distinct executions, updates polling rows, caps metadata and never retains response values', () => {
  const run = {
    id: '1',
    requestId: 'request',
    requestName: 'Original name',
    startedAt: 100,
    state: 'complete',
    status: 200,
    elapsedMs: 10,
    bytes: 30,
    body: 'PRIVATE',
    headers: [{ value: 'PRIVATE' }],
    tests: [],
    events: [],
    error: '',
  } as unknown as Run;
  const one = rememberRun([], run, 'New name');
  expect(one[0].name).toBe('Original name');
  expect(JSON.stringify(one)).not.toContain('PRIVATE');
  expect(rememberRun(one, { ...run, status: 201 }, 'name')).toHaveLength(1);
  expect(rememberRun(one, { ...run, id: '2', startedAt: 200 }, 'name')).toHaveLength(2);
  let out = one;
  for (let i = 0; i < 105; i++)
    out = rememberRun(out, { ...run, id: String(i), startedAt: i }, 'name');
  expect(out).toHaveLength(100);
});
it('uses local calendar dates rather than 24-hour durations for groups', () => {
  const now = new Date(2026, 10, 3, 1);
  expect(historyGroup(new Date(2026, 10, 3, 0).getTime(), now)).toBe('Today');
  expect(historyGroup(new Date(2026, 10, 2, 1).getTime(), now)).toBe('Yesterday');
  expect(historyGroup(new Date(2026, 9, 31, 23).getTime(), now)).not.toBe('Yesterday');
});

it('bounds retained completed response payload while keeping latest and active runs', () => {
  let current = {};
  for (let i = 0; i < 20; i++)
    current = retainResponse(current, {
      id: String(i),
      requestId: String(i),
      startedAt: i,
      state: 'complete',
      body: 'x'.repeat(1024 * 1024),
      events: [],
    } as Run);
  expect(Object.keys(current)).toHaveLength(8);
  expect(current).toHaveProperty('19');
  expect(current).not.toHaveProperty('0');
});
