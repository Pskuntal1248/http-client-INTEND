import { describe, it, expect } from 'vitest';
import {
  parseWorkspace,
  parseFolderValues,
  folderValuesIn,
  withFolderValues,
  emptyWorkspace,
  blankRequest,
} from '../src/types';
const good = { A: [{ key: 'base', value: 'ordinary' }], 'A/B': [{ key: 'n', value: 'child' }] };
describe('folder values in workspace files', () => {
  it('accepts valid records and round-trips export text', () => {
    expect(Object.keys(parseFolderValues(good))).toEqual(['A', 'A/B']);
    const text = withFolderValues(JSON.stringify(emptyWorkspace), good);
    expect(folderValuesIn(text)).toEqual(good);
    expect(folderValuesIn(withFolderValues(text, undefined))).toBeUndefined();
    expect(folderValuesIn(JSON.stringify(emptyWorkspace))).toBeUndefined();
  });
  it('parseWorkspace accepts and validates folderValues', () => {
    const w = { ...emptyWorkspace, requests: [blankRequest('A')], folderValues: good };
    expect(() => parseWorkspace(JSON.stringify(w))).not.toThrow();
    for (const bad of [
      { ...emptyWorkspace, folderValues: { 'bad//path': [] } },
      { ...emptyWorkspace, folderValues: { ' A': [] } },
      { ...emptyWorkspace, folderValues: { A: [{ key: 'api_token', value: 'x' }] } },
      { ...emptyWorkspace, folderValues: { A: [{ key: 'x', value: '{{y}}' }] } },
      { ...emptyWorkspace, folderValues: { A: [{ key: 'x', value: 'v', extra: 1 }] } },
      {
        ...emptyWorkspace,
        folderValues: {
          A: [
            { key: 'x', value: 'v' },
            { key: 'x', value: 'w' },
          ],
        },
      },
      { ...emptyWorkspace, folderValues: [] },
    ])
      expect(() => parseWorkspace(JSON.stringify(bad))).toThrow();
  });
  it('rejects oversized and invalid rows', () => {
    expect(() =>
      parseFolderValues(Object.fromEntries(Array.from({ length: 201 }, (_, i) => ['F' + i, []]))),
    ).toThrow();
    expect(() =>
      parseFolderValues({
        A: Array.from({ length: 201 }, (_, i) => ({ key: 'k' + i, value: 'v' })),
      }),
    ).toThrow();
    expect(() => parseFolderValues({ A: [{ key: 'x', value: 'v'.repeat(5000) }] })).toThrow();
    expect(() => parseFolderValues({ 'A/B/C': [] })).not.toThrow();
  });
});
