import { it, expect } from 'vitest';
import { positions, bindingHints, requestPreview } from '../src/lib/scenario-canvas';
import { blankRequest, emptyWorkspace } from '../src/types';
import type { ScenarioForm } from '../src/lib/scenario-form';
it('deterministic bounded-grid positions independent of scenario semantics', () => {
  const nodes = Array.from({ length: 100 }, (_, i) => ({
    id: 'n' + i,
    requestId: 'r',
    repeat: 1,
    retries: 0,
    delayMs: 0,
    onSuccess: '',
    onFailure: '',
    condition: { kind: 'always' },
  }));
  const s: ScenarioForm = { version: 1, name: 'grid', entry: 'n0', maxSteps: 100, nodes };
  const p = positions(s);
  expect(Object.keys(p)).toHaveLength(100);
  expect(p.n0).toEqual({ x: 55, y: 115 });
  expect(p.n3.y).toBe(115);
  expect(s.nodes[0].onSuccess).toBe('');
});
it('capture hints require enabled capture and exact template,never claim execution', () => {
  const a = blankRequest(),
    b = blankRequest();
  a.id = 'a';
  b.id = 'b';
  a.captures = [{ key: 'token', value: '/token', enabled: true, secret: true }];
  b.headers = [{ key: 'Authorization', value: 'Bearer {{token}}', enabled: true, secret: true }];
  const nodes = [a, b].map((r) => ({
    id: r.id,
    requestId: r.id,
    repeat: 1,
    retries: 0,
    delayMs: 0,
    onSuccess: '',
    onFailure: '',
    condition: { kind: 'always' },
  }));
  const s: ScenarioForm = { version: 1, name: 'map', entry: 'a', maxSteps: 2, nodes };
  const w = { ...emptyWorkspace, requests: [a, b] };
  expect(bindingHints(s, w)).toEqual([
    { source: 'a', target: 'b', key: 'token', pointer: '/token' },
  ]);
  a.captures[0].enabled = false;
  expect(bindingHints(s, w)).toEqual([]);
});
it('preview masks named/session secrets without mutating actual request', () => {
  const r = blankRequest();
  r.auth.secret = 'private';
  r.body = 'private body requires review';
  r.headers = [{ key: 'authorization', value: 'Bearer private', enabled: true, secret: false }];
  r.upload = { name: 'x', data: 'private', mime: 'text/plain' };
  const p = requestPreview(r)!;
  expect(p.auth.secret).toBe('');
  expect(p.headers[0].value).toBe('[hidden]');
  expect(p.upload).toBeNull();
  expect(p.body).toBe(r.body);
  expect(r.auth.secret).toBe('private');
  expect(r.headers[0].value).toBe('Bearer private');
});
import {
  scenarioForm,
  renameScenarioNode,
  removeScenarioNode,
  upgradeScenario,
} from '../src/lib/scenario-form';
it('typed renaming preserves predicate/binding sources and blocks destructive removal', () => {
  const node = (id: string) => ({
    id,
    type: 'request' as const,
    requestId: id,
    repeat: 1,
    retries: 0,
    delayMs: 0,
    onSuccess: id === 'a' ? 'b' : '',
    onFailure: '',
    condition: { kind: 'always' },
    bindings: [],
  });
  const s: ScenarioForm = {
    version: 2,
    name: 'typed',
    entry: 'a',
    maxSteps: 4,
    nodes: [
      node('a'),
      {
        ...node('b'),
        bindings: [{ source: 'a', pointer: '/id', target: 'query', key: 'id', prefix: '' }],
      },
    ],
  };
  const renamed = renameScenarioNode(s, 'a', 'login');
  expect(renamed.nodes[1].bindings![0].source).toBe('login');
  expect(scenarioForm(JSON.stringify(renamed)).version).toBe(2);
  expect(() => removeScenarioNode(s, 'a')).toThrow();
  const old = {
    ...s,
    version: 1 as const,
    nodes: [{ ...node('a'), condition: { kind: 'previous-passed' } }],
  };
  expect(() => upgradeScenario(old)).toThrow('explicitly');
});
it('persists positions as data and rejects invalid or dangling layout', () => {
  const n = {
    id: 'a',
    requestId: 'r',
    repeat: 1,
    retries: 0,
    delayMs: 0,
    onSuccess: '',
    onFailure: '',
    condition: { kind: 'always' },
  };
  const s = {
    version: 1,
    name: 'Saved layout',
    entry: 'a',
    maxSteps: 1,
    nodes: [n],
    layout: { a: { x: 120, y: 240 } },
  };
  expect(scenarioForm(JSON.stringify(s)).layout!.a).toEqual({ x: 120, y: 240 });
  for (const layout of [
    { a: { x: 1, y: 240 } },
    { missing: { x: 100, y: 200 } },
    { a: { x: 200.5, y: 240 } },
  ])
    expect(() => scenarioForm(JSON.stringify({ ...s, layout }))).toThrow('position');
});
