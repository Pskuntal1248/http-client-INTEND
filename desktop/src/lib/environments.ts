import { Workspace } from '../types';
export const environmentColors = ['neutral', 'red', 'amber', 'green', 'blue', 'violet'] as const;
export function moveEnvironment(w: Workspace, id: string, direction: -1 | 1): Workspace {
  const at = w.environments.findIndex((e) => e.id === id),
    next = at + direction;
  if (at < 0 || next < 0 || next >= w.environments.length) return w;
  const values = [...w.environments];
  [values[at], values[next]] = [values[next], values[at]];
  return { ...w, environments: values };
}
export function renameEnvironment(w: Workspace, id: string, name: string): Workspace {
  const clean = name.trim();
  if (!clean || clean.length > 100) throw Error('Use an environment name from 1 to 100 characters');
  return {
    ...w,
    environments: w.environments.map((e) => (e.id === id ? { ...e, name: clean } : e)),
  };
}
