import type { Assertion } from '../types';
/** Data-only pack: no scripts, execution hooks, network, model or filesystem actions. */
export function assertionPack(text: string): { name: string; assertions: Assertion[] } {
  if (new TextEncoder().encode(text).length > 65536) throw Error('Pack exceeds64KB');
  const x = JSON.parse(text);
  if (
    !x ||
    typeof x !== 'object' ||
    Array.isArray(x) ||
    Object.keys(x).some((k) => !['version', 'name', 'assertions'].includes(k)) ||
    x.version !== 1 ||
    typeof x.name !== 'string' ||
    !x.name.trim() ||
    x.name.length > 100 ||
    !Array.isArray(x.assertions) ||
    x.assertions.length < 1 ||
    x.assertions.length > 100
  )
    throw Error('Use version1,name1..100 and1..100assertions only');
  for (const a of x.assertions) {
    if (
      !a ||
      typeof a !== 'object' ||
      Array.isArray(a) ||
      Object.keys(a).some((k) => !['target', 'operator', 'expected'].includes(k)) ||
      typeof a.target !== 'string' ||
      a.target.length > 512 ||
      !a.target ||
      typeof a.expected !== 'string' ||
      typeof a.operator !== 'string' ||
      !['equals', 'contains', 'exists', 'lessThan', 'schema', 'jsonpathEquals'].includes(a.operator)
    )
      throw Error('Unsupported assertion pack row');
    if (a.operator === 'schema') {
      const s = JSON.parse(a.expected);
      if (s === null || (typeof s !== 'boolean' && typeof s !== 'object') || Array.isArray(s))
        throw Error('Schema must be object/boolean');
    }
    if (a.operator === 'jsonpathEquals') {
      if (!a.target.startsWith('$') || !Array.isArray(JSON.parse(a.expected)))
        throw Error('JSONPath target/orderedexpectedarrayrequired');
    }
  }
  return { name: x.name, assertions: x.assertions.map((a: Assertion) => ({ ...a })) };
}

export type WorkspacePack = { version: 1; name: string; assertions: Assertion[] };
export function workspacePacks(value: unknown): WorkspacePack[] {
  if (
    !Array.isArray(value) ||
    value.length > 30 ||
    new TextEncoder().encode(JSON.stringify(value)).length > 262144
  )
    throw Error('Workspace packs require at most30 packs/256KB');
  const names = new Set<string>();
  return value.map((x) => {
    const pack = { version: 1 as const, ...assertionPack(JSON.stringify(x)) };
    if (names.has(pack.name)) throw Error('Duplicate workspace pack name');
    names.add(pack.name);
    return pack;
  });
}
export function mergeWorkspacePacks(
  existing: WorkspacePack[],
  incoming: WorkspacePack[],
): WorkspacePack[] {
  const out = workspacePacks(existing);
  for (const pack of workspacePacks(incoming)) {
    const prior = out.find((p) => p.name === pack.name);
    if (prior && JSON.stringify(prior) !== JSON.stringify(pack))
      throw Error('Workspace pack conflict: ' + pack.name + '. Rename it in import review.');
    if (!prior) out.push(pack);
  }
  return workspacePacks(out);
}
