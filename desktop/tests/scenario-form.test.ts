import { it, expect } from 'vitest';
import { scenarioForm, renameScenarioNode, removeScenarioNode } from '../src/lib/scenario-form';
const node = (id: string, onSuccess = '') => ({
  id,
  requestId: 'r',
  repeat: 1,
  retries: 0,
  delayMs: 0,
  onSuccess,
  onFailure: '',
  condition: { kind: 'always' },
});
const plan = () => ({
  version: 1,
  name: 'Example',
  entry: 'a',
  maxSteps: 10,
  nodes: [node('a', 'b'), node('b')],
});
it('renames references atomically and blocks destructive incoming-edge removal', () => {
  const s = scenarioForm(JSON.stringify(plan()));
  const next = renameScenarioNode(s, 'b', 'newNode');
  expect(next.nodes[0].onSuccess).toBe('newNode');
  expect(next.nodes[1].id).toBe('newNode');
  expect(s.nodes[1].id).toBe('b');
  expect(() => removeScenarioNode(s, 'b')).toThrow('incoming');
  expect(() => removeScenarioNode(s, 'a')).toThrow();
  expect(() => renameScenarioNode(s, 'b', 'a')).toThrow();
  s.nodes[0].onSuccess = '';
  expect(removeScenarioNode(s, 'b').nodes).toHaveLength(1);
});
it('refuses unsupported/malformed forms without dropping data', () => {
  for (const extra of [
    { script: 'x' },
    { maxSteps: 501 },
    { nodes: [node('a'), node('a')] },
    { entry: 'missing' },
    { nodes: [{ ...node('a'), condition: { kind: 'script' } }] },
  ])
    expect(() => scenarioForm(JSON.stringify({ ...plan(), ...extra }))).toThrow();
  expect(scenarioForm(JSON.stringify(plan())).nodes).toHaveLength(2);
});
