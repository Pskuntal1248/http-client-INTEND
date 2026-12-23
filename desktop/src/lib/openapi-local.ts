/** Resolve only a selected OpenAPI reference chain. Never fetch or expand a schema tree. */
export function localObject(root: unknown, value: any): any {
  const seen = new Set<string>();
  let current = value;
  for (
    let depth = 0;
    current && typeof current === 'object' && Object.hasOwn(current, '$ref');
    depth++
  ) {
    const ref = current.$ref;
    if (typeof ref !== 'string' || !ref.startsWith('#/'))
      throw Error(
        'Only local OpenAPI JSON-pointer references are supported; no external fetch performed',
      );
    if (depth >= 24 || seen.has(ref)) throw Error('Cyclic or too-deep OpenAPI reference');
    seen.add(ref);
    if (Object.keys(current).some((k) => k !== '$ref' && !['summary', 'description'].includes(k)))
      throw Error('OpenAPI reference siblings need manual review');
    let target: any = root;
    for (const raw of ref.slice(2).split('/')) {
      if (/~(?![01])/u.test(raw)) throw Error('Invalid OpenAPI reference escape');
      const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
      if (!target || typeof target !== 'object' || !Object.hasOwn(target, key))
        throw Error('Missing OpenAPI reference target');
      target = target[key];
    }
    if (!target || typeof target !== 'object' || Array.isArray(target))
      throw Error('OpenAPI reference target must be an object');
    current = target;
  }
  return current;
}
