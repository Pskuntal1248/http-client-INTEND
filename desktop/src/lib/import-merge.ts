import { Workspace, ApiRequest } from '../types';
export type MergeChange = {
  kind: 'add' | 'replace';
  name: string;
  collection: string;
  id: string;
  fields: string[];
};
const identity = (r: ApiRequest) => JSON.stringify([r.collection, r.name, r.protocol]);
export function importPlan(
  existing: Workspace,
  incoming: Workspace,
  merge: boolean,
  active: Set<string>,
  choices?: Record<string, string[]>,
) {
  const keys = new Map<string, ApiRequest[]>();
  for (const r of existing.requests) {
    const key = identity(r);
    keys.set(key, [...(keys.get(key) || []), r]);
  }
  const changes: MergeChange[] = [],
    replacements = new Map<string, ApiRequest>(),
    adds: ApiRequest[] = [],
    seen = new Set<string>();
  for (const r of incoming.requests) {
    const key = identity(r);
    if (merge && seen.has(key))
      throw Error(
        'Incoming requests have ambiguous duplicate folder/name/protocol identities. Rename them before merging.',
      );
    seen.add(key);
    const matches = merge ? keys.get(key) || [] : [];
    if (matches.length > 1)
      throw Error(
        `Merge is ambiguous for ${r.collection}/${r.name}. Existing duplicate names must be renamed first.`,
      );
    const before = matches[0];
    if (before) {
      if (active.has(before.id))
        throw Error('Stop active requests before replacing imported data.');
      let after = { ...r, id: before.id };
      if (choices) {
        const selected = choices[before.id];
        if (!selected) throw Error('Every replacement needs explicit field review.');
        const chosen = new Set(selected);
        if (
          selected.some(
            (k) =>
              ['id', 'name', 'collection', 'protocol'].includes(k) ||
              ![...Object.keys(before), ...Object.keys(r)].includes(k),
          )
        )
          throw Error('Invalid merge field selection');
        after = { ...before };
        for (const key of chosen) {
          if (key in r)
            (after as unknown as Record<string, unknown>)[key] = (
              r as unknown as Record<string, unknown>
            )[key];
          else delete (after as unknown as Record<string, unknown>)[key];
        }
      }
      replacements.set(before.id, after);
      const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
        (k) =>
          k !== 'id' &&
          JSON.stringify(before[k as keyof ApiRequest]) !==
            JSON.stringify(after[k as keyof ApiRequest]),
      );
      changes.push({
        kind: 'replace',
        id: before.id,
        name: r.name,
        collection: r.collection,
        fields,
      });
    } else {
      if (existing.requests.some((x) => x.id === r.id))
        throw Error(
          'An imported request ID already exists. Use a new workspace or explicit reviewed merge; nothing overwritten.',
        );
      adds.push(r);
      changes.push({ kind: 'add', id: r.id, name: r.name, collection: r.collection, fields: [] });
    }
  }
  return {
    changes,
    requests: [...existing.requests.map((r) => replacements.get(r.id) || r), ...adds],
  };
}
