import { describe, it, expect } from 'vitest';
import { assertionPack } from '../src/lib/extension-pack';
describe('data-only assertionpack', () => {
  it('preserves exact ordereddata and rejects executable/unknown shape', () => {
    const row = { target: 'status', operator: 'equals', expected: '200' },
      text = JSON.stringify({ version: 1, name: 'checks', assertions: [row] });
    expect(assertionPack(text).assertions).toEqual([row]);
    for (const x of [
      { version: 1, name: 'x', assertions: [row], script: 'bad' },
      { version: 1, name: 'x', assertions: [{ ...row, operator: 'execute' }] },
      { version: 1, name: 'x', assertions: [{ ...row, url: 'https://invalid' }] },
      { version: 1, name: 'x', assertions: Array(101).fill(row) },
    ])
      expect(() => assertionPack(JSON.stringify(x))).toThrow();
  });
  it('validates schema/jsonpathcontainer without executingorclaimingfullsupport', () => {
    expect(
      assertionPack(
        JSON.stringify({
          version: 1,
          name: 'x',
          assertions: [{ target: '$', operator: 'jsonpathEquals', expected: '[]' }],
        }),
      ).assertions,
    ).toHaveLength(1);
    for (const a of [
      { target: 'body', operator: 'schema', expected: 'null' },
      { target: '$', operator: 'jsonpathEquals', expected: '{}' },
    ])
      expect(() =>
        assertionPack(JSON.stringify({ version: 1, name: 'x', assertions: [a] })),
      ).toThrow();
  });
});
import { workspacePacks, mergeWorkspacePacks } from '../src/lib/extension-pack';
import { emptyWorkspace, parseWorkspace, portable } from '../src/types';
import { batchSources } from '../src/lib/import-batch';
it('workspace pack lifecycle and conflicting imports', () => {
  const pack = {
    version: 1 as const,
    name: 'checks',
    assertions: [{ target: 'status', operator: 'equals', expected: '200' }],
  };
  const w = { ...structuredClone(emptyWorkspace), extensionPacks: [pack] };
  expect(parseWorkspace(JSON.stringify(w)).extensionPacks).toEqual([pack]);
  expect(portable(w).extensionPacks).toEqual([pack]);
  expect(mergeWorkspacePacks([pack], [pack])).toEqual([pack]);
  expect(() =>
    mergeWorkspacePacks(
      [pack],
      [{ ...pack, assertions: [{ ...pack.assertions[0], expected: '201' }] }],
    ),
  ).toThrow('conflict');
  expect(() => workspacePacks([pack, pack])).toThrow('Duplicate');
  expect(() =>
    parseWorkspace(JSON.stringify({ ...w, extensionPacks: [{ ...pack, script: 'bad' }] })),
  ).toThrow();
  expect(
    batchSources([
      { name: 'workspace-a.json', text: JSON.stringify(w) },
      { name: 'workspace-b.json', text: JSON.stringify(w) },
    ]).workspace.extensionPacks,
  ).toEqual([pack]);
});
