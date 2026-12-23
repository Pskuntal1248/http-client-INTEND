import type { Assertion } from '../types';
export function responseAssertion(
  text: string,
  target: string,
  operator: 'equals' | 'contains' | 'exists',
): Assertion {
  if (new TextEncoder().encode(text).length > 2 * 1024 * 1024) throw Error('Response exceeds2MB');
  if (target !== 'body' && !target.startsWith('/'))
    throw Error('Use body or a JSON Pointer beginning with /');
  if (target.length > 1024 || target.split('/').length > 33 || /~(?![01])/.test(target))
    throw Error('JSON Pointer exceeds supported depth or escaping');
  let value: unknown = text;
  if (target !== 'body') {
    value = JSON.parse(text);
    for (const part of target.slice(1).split('/')) {
      const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
      if (
        !value ||
        typeof value !== 'object' ||
        (Array.isArray(value) && !/^(0|[1-9][0-9]*)$/.test(key)) ||
        !Object.prototype.hasOwnProperty.call(value, key)
      )
        throw Error('Pointer missing in this response');
      value = (value as Record<string, unknown>)[key];
    }
  }
  if (operator !== 'exists' && target !== 'body') {
    const queue = [value];
    while (queue.length) {
      const item = queue.pop();
      if (typeof item === 'number')
        throw Error(
          'Numeric JSON drafts refused to avoid browser precision changes. Use exists, body text, or review a manual test.',
        );
      if (item && typeof item === 'object') queue.push(...Object.values(item));
    }
  }
  const expected =
    operator === 'exists' ? '' : typeof value === 'string' ? value : JSON.stringify(value);
  if (new TextEncoder().encode(expected).length > 65536)
    throw Error('Draft expected value exceeds64KB; choose a smaller JSON Pointer');
  return { target, operator, expected };
}

/** Draft only capture metadata. Never copies a response value into workspace JSON. */
export function responseCapture(text: string, pointer: string, key: string) {
  if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/.test(key))
    throw Error(
      'Capture name must be1..128letters/digits/underscore/dot/hyphen,startingletter/underscore',
    );
  if (!pointer.startsWith('/'))
    throw Error('Capture needs a JSON Pointer beginning with /,not body');
  responseAssertion(text, pointer, 'exists');
  let value: unknown = JSON.parse(text);
  for (const part of pointer.slice(1).split('/'))
    value = (value as Record<string, unknown>)[part.replace(/~1/g, '/').replace(/~0/g, '~')];
  if (value === null || typeof value === 'object')
    throw Error('Choose a non-null primitive string/number/boolean. No object/array capture draft');
  return { key, value: pointer, enabled: true, secret: true };
}

/** Observed type/shape only. No literals,required-fields or inferred contract constraints. */
export function responseSchema(text: string, target: string): Assertion {
  responseAssertion(text, target, 'exists');
  let value: unknown = JSON.parse(text);
  if (target !== 'body')
    for (const part of target.slice(1).split('/'))
      value = (value as Record<string, unknown>)[part.replace(/~1/g, '/').replace(/~0/g, '~')];
  let work = 0;
  function shape(v: unknown, depth: number): Record<string, unknown> {
    if (++work > 1000 || depth > 16) throw Error('Observed schema bound1000nodes/depth16');
    if (v === null) return { type: 'null' };
    if (typeof v === 'string') return { type: 'string' };
    if (typeof v === 'boolean') return { type: 'boolean' };
    if (typeof v === 'number') return { type: 'number' };
    if (Array.isArray(v)) {
      const variants = new Map<string, Record<string, unknown>>();
      for (const item of v) {
        const s = shape(item, depth + 1);
        variants.set(JSON.stringify(s), s);
        if (variants.size > 20) throw Error('Array exceeds20observed shapes');
      }
      return variants.size
        ? {
            type: 'array',
            items:
              variants.size === 1 ? [...variants.values()][0] : { anyOf: [...variants.values()] },
          }
        : { type: 'array' };
    }
    if (v && typeof v === 'object') {
      const properties: Record<string, unknown> = Object.create(null);
      for (const key of Object.keys(v).sort())
        properties[key] = shape((v as Record<string, unknown>)[key], depth + 1);
      return { type: 'object', properties };
    }
    throw Error('Unsupported observed JSON value');
  }
  const schema = JSON.stringify(shape(value, 0), null, 2);
  if (new TextEncoder().encode(schema).length > 65536) throw Error('Observed schema exceeds64KB');
  return { target, operator: 'schema', expected: schema };
}
export function reviewedResponseAssertion(text: string): Assertion {
  const a = JSON.parse(text);
  if (
    !a ||
    typeof a !== 'object' ||
    Object.keys(a).sort().join(',') !== 'expected,operator,target' ||
    typeof a.expected !== 'string' ||
    typeof a.target !== 'string' ||
    !['equals', 'contains', 'exists', 'schema'].includes(a.operator) ||
    new TextEncoder().encode(a.expected).length > 65536 ||
    !(a.target === 'body' || a.target.startsWith('/')) ||
    a.target.length > 1024 ||
    a.target.split('/').length > 33 ||
    /~(?![01])/.test(a.target)
  )
    throw Error('Use a bounded body/JSON Pointer assertion');
  if (a.operator === 'schema') {
    const schema = JSON.parse(a.expected);
    if (!schema || typeof schema !== 'object' || Array.isArray(schema))
      throw Error('Schema draft must be JSON object');
  }
  return a;
}
