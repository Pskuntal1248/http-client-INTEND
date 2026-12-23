import { it, expect } from 'vitest';
import { importPlan } from '../src/lib/import-merge';
import { blankRequest, emptyWorkspace } from '../src/types';
it('updates exact identity only while keeping IDs, adds new records, never deletes', () => {
  const a = blankRequest('API'),
    keep = blankRequest('Other'),
    source = { ...a, id: 'new-source-id', url: 'https://new.example.com', body: 'changed' },
    added = { ...blankRequest('New'), name: 'New' };
  const w = { ...emptyWorkspace, requests: [a, keep] },
    incoming = { ...emptyWorkspace, requests: [source, added] };
  const plan = importPlan(w, incoming, true, new Set());
  expect(plan.requests).toHaveLength(3);
  expect(plan.requests[0].id).toBe(a.id);
  expect(plan.requests[0].url).toBe(source.url);
  expect(plan.requests[1]).toEqual(keep);
  expect(plan.changes[0].fields).toContain('body');
  expect(w.requests[0].body).toBe('');
});
it('rejects ambiguous existing or incoming identities and active requests', () => {
  const a = blankRequest('API'),
    w = { ...emptyWorkspace, requests: [a] },
    incoming = { ...emptyWorkspace, requests: [{ ...a, id: 'new' }] };
  expect(() =>
    importPlan({ ...w, requests: [a, { ...a, id: 'duplicate' }] }, incoming, true, new Set()),
  ).toThrow('ambiguous');
  expect(() =>
    importPlan(
      w,
      { ...incoming, requests: [incoming.requests[0], { ...a, id: 'other' }] },
      true,
      new Set(),
    ),
  ).toThrow('ambiguous');
  expect(() => importPlan(w, incoming, true, new Set([a.id]))).toThrow('Stop active');
});
it('normal add import never overwrites colliding IDs', () => {
  const a = blankRequest();
  expect(() =>
    importPlan(
      { ...emptyWorkspace, requests: [a] },
      { ...emptyWorkspace, requests: [a] },
      false,
      new Set(),
    ),
  ).toThrow('already exists');
});

it('review lists fields removed by replacement, and resolved ID identifies preserved record', () => {
  const before = {
      ...blankRequest('API'),
      id: 'stable',
      operationName: 'Before',
      jsonComments: true,
    },
    source = { ...blankRequest('API'), id: 'source-new' };
  const plan = importPlan(
    { ...emptyWorkspace, requests: [before] },
    { ...emptyWorkspace, requests: [source] },
    true,
    new Set(),
  );
  expect(plan.changes[0].fields).toContain('operationName');
  expect(plan.changes[0].fields).toContain('jsonComments');
  expect(plan.changes[0].id).toBe('stable');
  expect(plan.requests[0].id).toBe('stable');
  expect(plan.requests[0].operationName).toBeUndefined();
});
it('per-field choices retain existing body and remove chosen optional fields only', () => {
  const before = { ...blankRequest('API'), id: 'stable', body: 'keep local', jsonComments: true },
    source = {
      ...blankRequest('API'),
      id: 'source-new',
      url: 'https://incoming.example.com',
      body: 'incoming',
    };
  const old = { ...emptyWorkspace, requests: [before] },
    incoming = { ...emptyWorkspace, requests: [source] };
  const plan = importPlan(old, incoming, true, new Set(), { stable: ['url', 'jsonComments'] });
  expect(plan.requests[0].body).toBe('keep local');
  expect(plan.requests[0].url).toBe(source.url);
  expect(plan.requests[0].jsonComments).toBeUndefined();
  expect(() => importPlan(old, incoming, true, new Set(), {})).toThrow('explicit');
  expect(() => importPlan(old, incoming, true, new Set(), { stable: ['id'] })).toThrow('Invalid');
});
