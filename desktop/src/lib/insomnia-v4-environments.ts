import { Environment, Workspace } from '../types';
import { insomniaEnvironments } from './insomnia-environments';
/** Legacy resource graph only. No private/deep environments, scripts or evaluation. */
export function applyInsomniaV4Environments(
  resources: any[],
  w: Workspace,
  requestOrigins: Map<string, string>,
): Workspace {
  const records = new Map<string, any>();
  for (const r of resources) {
    if (!r || typeof r !== 'object' || typeof r._id !== 'string' || !r._id || records.has(r._id))
      throw Error('Insomnia resources require unique IDs');
    if (r._type === 'request_group' && r.environment && Object.keys(r.environment).length)
      throw Error('Folder environment inheritance needs manual migration');
    records.set(r._id, r);
  }
  const envs = resources.filter((r) => r._type === 'environment');
  if (!envs.length) return w;
  const bases = envs.filter((e) => records.get(e.parentId)?._type === 'workspace');
  if (!bases.length) throw Error('Insomnia environment parent workspace is missing');
  const used = new Set<string>(),
    byWorkspace = new Map<string, Environment[]>();
  for (const base of bases) {
    if (byWorkspace.has(base.parentId))
      throw Error('Multiple Insomnia base environments for one workspace need manual migration');
    const subs = envs.filter((e) => e.parentId === base._id);
    for (const raw of [base, ...subs]) {
      if (raw.isPrivate || raw.meta?.isPrivate)
        throw Error('Private Insomnia environments need manual migration');
      used.add(raw._id);
    }
    const normalized = {
      name: base.name,
      data: base.data,
      confidentialKeys: base.confidentialKeys,
      subEnvironments: subs.map((e) => ({
        name: e.name,
        data: e.data,
        confidentialKeys: e.confidentialKeys,
      })),
    };
    byWorkspace.set(base.parentId, insomniaEnvironments(normalized, 'Insomnia environment'));
  }
  if (used.size !== envs.length)
    throw Error('Nested, cyclic or orphan Insomnia environments need manual migration');
  const all = [...byWorkspace.values()].flat();
  if (all.length > 100) throw Error('Insomnia environment count exceeds100');
  for (const r of w.requests) {
    let id = requestOrigins.get(r.id) || '',
      depth = 0;
    while (records.has(id) && records.get(id)._type !== 'workspace') {
      if (++depth > 13) throw Error('Invalid Insomnia request parent graph');
      id = records.get(id).parentId;
    }
    if (records.get(id)?._type !== 'workspace') throw Error('Request parent workspace missing');
    const env = byWorkspace.get(id);
    if (env) r.environmentId = env[0].id;
    else {
      let fallback = all.find((e) => e.id === 'insomnia-no-environment');
      if (!fallback) {
        fallback = {
          id: 'insomnia-no-environment',
          name: 'Insomnia requests without environment',
          values: [],
        };
        all.push(fallback);
      }
      r.environmentId = fallback.id;
    }
  }
  if (all.length > 100) throw Error('Insomnia environment count exceeds100');
  return { ...w, environments: all, selectedEnvironment: all[0].id };
}
