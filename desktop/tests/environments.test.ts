import { it, expect } from 'vitest';
import { moveEnvironment, renameEnvironment } from '../src/lib/environments';
import { emptyWorkspace } from '../src/types';
it('reorders by stable ID without changing selection/bindings and guards edges', () => {
  const w = {
    ...emptyWorkspace,
    environments: [
      { id: 'a', name: 'A', values: [] },
      { id: 'b', name: 'B', values: [] },
    ],
    selectedEnvironment: 'b',
  };
  const moved = moveEnvironment(w, 'b', -1);
  expect(moved.environments.map((e) => e.id)).toEqual(['b', 'a']);
  expect(moved.selectedEnvironment).toBe('b');
  expect(moveEnvironment(moved, 'b', -1)).toBe(moved);
  expect(renameEnvironment(w, 'a', ' New ').environments[0].name).toBe('New');
  expect(() => renameEnvironment(w, 'a', ' ')).toThrow();
});
