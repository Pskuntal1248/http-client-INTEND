export type MergeChoice = 'base' | 'ours' | 'theirs';
export type MergeConflict = {
  path: string;
  reason: string;
  base: unknown;
  ours: unknown;
  theirs: unknown;
  baseMissing: boolean;
  oursMissing: boolean;
  theirsMissing: boolean;
};
const missing = Symbol('missing');
type Value = unknown | typeof missing;
const equal = (a: Value, b: Value): boolean => {
  if (a === missing || b === missing) return a === b;
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => equal(x, b[i]));
  if (
    a &&
    b &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const ak = Object.keys(a),
      bk = Object.keys(b);
    return (
      ak.length === bk.length &&
      ak.every(
        (k) =>
          Object.hasOwn(b, k) &&
          equal((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
      )
    );
  }
  return false;
};
const object = (v: Value): v is Record<string, unknown> =>
  v !== missing && v !== null && typeof v === 'object' && !Array.isArray(v);
const pointer = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');
/** Local draft only. No writes, inferred edits or executable patch paths. */
export function semanticMerge(
  baseText: string,
  oursText: string,
  theirsText: string,
  choices: Record<string, MergeChoice> = {},
) {
  for (const text of [baseText, oursText, theirsText])
    if (new TextEncoder().encode(text).length > 262144) throw Error('Conflict input exceeds256KB');
  const parse = (s: string) =>
    JSON.parse(s, (key, value) => {
      if (['__proto__', 'prototype', 'constructor'].includes(key))
        throw Error('Unsafe JSON object key');
      return value;
    });
  const base = parse(baseText),
    ours = parse(oursText),
    theirs = parse(theirsText);
  for (const root of [base, ours, theirs]) {
    let seen = 0;
    const stack: [unknown, number][] = [[root, 0]];
    while (stack.length) {
      const [v, d] = stack.pop()!;
      if (++seen > 50000 || d > 32) throw Error('Merge input exceeds50000nodes/depth32');
      if (v && typeof v === 'object')
        for (const child of Object.values(v)) stack.push([child, d + 1]);
    }
  }
  const conflicts: MergeConflict[] = [];
  let nodes = 0;
  function clash(path: string, b: Value, o: Value, t: Value, reason: string): Value {
    const selected = choices[path];
    if (selected) return selected === 'base' ? b : selected === 'ours' ? o : t;
    conflicts.push({
      path,
      reason,
      base: b === missing ? null : b,
      ours: o === missing ? null : o,
      theirs: t === missing ? null : t,
      baseMissing: b === missing,
      oursMissing: o === missing,
      theirsMissing: t === missing,
    });
    return o;
  }
  function walk(b: Value, o: Value, t: Value, path: string, depth: number): Value {
    if (++nodes > 50000 || depth > 32) throw Error('Merge draft exceeds50000nodes/depth32');
    if (equal(o, t)) return o;
    if (equal(b, o)) return t;
    if (equal(b, t)) return o;
    if (o === missing || t === missing || b === missing)
      return clash(path, b, o, t, 'Concurrent addition or edit/delete conflict');
    if (object(b) && object(o) && object(t)) {
      const out: Record<string, unknown> = {};
      for (const k of new Set([...Object.keys(b), ...Object.keys(o), ...Object.keys(t)])) {
        const value = walk(
          Object.hasOwn(b, k) ? b[k] : missing,
          Object.hasOwn(o, k) ? o[k] : missing,
          Object.hasOwn(t, k) ? t[k] : missing,
          path + '/' + pointer(k),
          depth + 1,
        );
        if (value !== missing) out[k] = value;
      }
      return out;
    }
    if (['/requests', '/environments'].includes(path) && [b, o, t].every(Array.isArray)) {
      const arrays = [b, o, t] as unknown[][];
      if (
        !arrays.every(
          (a) =>
            a.length <= 10000 &&
            a.every((x) => object(x) && typeof x.id === 'string' && x.id.length > 0) &&
            new Set(a.map((x) => (x as Record<string, unknown>).id)).size === a.length,
        )
      )
        return clash(path, b, o, t, 'Missing or duplicate stable IDs');
      const ids = arrays.map((a) => a.map((x) => (x as { id: string }).id));
      const common = ids[0].filter((id) => ids[1].includes(id) && ids[2].includes(id));
      const stable = (a: string[]) => a.filter((id) => common.includes(id));
      if (!equal(stable(ids[0]), stable(ids[1])) || !equal(stable(ids[0]), stable(ids[2])))
        return clash(
          path,
          b,
          o,
          t,
          'Concurrent array edits include an order change; choose exact array',
        );
      const maps = arrays.map((a) => new Map(a.map((x) => [(x as { id: string }).id, x])));
      const out: unknown[] = [];
      for (const id of new Set(ids.flat())) {
        const v = walk(
          ...(maps.map((m) => (m.has(id) ? m.get(id) : missing)) as [Value, Value, Value]),
          path + '/@id=' + pointer(id),
          depth + 1,
        );
        if (v !== missing) out.push(v);
      }
      return out;
    }
    return clash(
      path,
      b,
      o,
      t,
      Array.isArray(o) || Array.isArray(t)
        ? 'Ordered array edits require explicit whole-array choice'
        : 'Overlapping value edits',
    );
  }
  const value = walk(base, ours, theirs, '', 0);
  if (value === missing) throw Error('Root deletion is unsupported');
  const draft = JSON.stringify(value, null, 2);
  if (new TextEncoder().encode(draft).length > 262144) throw Error('Combined draft exceeds256KB');
  return { draft, conflicts };
}
