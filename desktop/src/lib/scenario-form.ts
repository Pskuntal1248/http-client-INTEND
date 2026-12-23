export type Binding = {
  source: string;
  pointer: string;
  target: 'header' | 'query' | 'body' | 'path';
  key: string;
  prefix: string;
};
export type Predicate = {
  source: string;
  pointer: string;
  operator: 'equals' | 'notEquals' | 'exists' | 'greaterThan' | 'lessThan';
  expected: string | number | boolean | null;
};
export type ScenarioNode = {
  type?: 'request' | 'poll' | 'assert' | 'if' | 'stop';
  predicate?: Predicate;
  bindings?: Binding[];
  maxAttempts?: number;
  waitMs?: number;
  timeoutMs?: number;
  stopState?: 'passed' | 'failed';
  id: string;
  requestId: string;
  repeat: number;
  retries: number;
  delayMs: number;
  onSuccess: string;
  onFailure: string;
  condition: { kind: string; status?: number };
};
export type ScenarioForm = {
  version: 1 | 2;
  name: string;
  entry: string;
  maxSteps: number;
  layout?: Record<string, { x: number; y: number }>;
  nodes: ScenarioNode[];
};
/** Shape gate for editing only. Backend remains authoritative for bind/execution. */
export function scenarioForm(text: string): ScenarioForm {
  if (text.length > 65536) throw Error('Definition exceeds64KB');
  validateLayout(JSON.parse(text));
  if (JSON.parse(text).version === 2) return typedForm(text);
  if (text.length > 65536) throw Error('Definition exceeds64KB');
  const s = JSON.parse(text);
  const keys = (o: any, allowed: string[]) =>
    o &&
    typeof o === 'object' &&
    !Array.isArray(o) &&
    Object.keys(o).every((k) => allowed.includes(k));
  if (
    !keys(s, ['version', 'name', 'entry', 'maxSteps', 'nodes', 'layout']) ||
    s.version !== 1 ||
    typeof s.name !== 'string' ||
    typeof s.entry !== 'string' ||
    !Number.isInteger(s.maxSteps) ||
    s.maxSteps < 1 ||
    s.maxSteps > 500 ||
    !Array.isArray(s.nodes) ||
    !s.nodes.length ||
    s.nodes.length > 100
  )
    throw Error('Structured form needs supported version1 definition and1..100nodes');
  const ids = new Set<string>();
  for (const n of s.nodes) {
    if (
      !keys(n, [
        'id',
        'requestId',
        'repeat',
        'retries',
        'delayMs',
        'onSuccess',
        'onFailure',
        'condition',
      ]) ||
      typeof n.id !== 'string' ||
      !/^[A-Za-z][A-Za-z0-9_-]{0,99}$/.test(n.id) ||
      ids.has(n.id) ||
      typeof n.requestId !== 'string' ||
      typeof n.onSuccess !== 'string' ||
      typeof n.onFailure !== 'string' ||
      !keys(n.condition, ['kind', 'status']) ||
      !['always', 'previous-passed', 'previous-failed', 'previous-status'].includes(
        n.condition.kind,
      )
    )
      throw Error('Unsupported node structure;fix JSON first');
    ids.add(n.id);
    for (const [k, min, max] of [
      ['repeat', 1, 20],
      ['retries', 0, 3],
      ['delayMs', 0, 10000],
    ] as const)
      if (!Number.isInteger(n[k]) || n[k] < min || n[k] > max) throw Error('Invalid node bounds');
    if (
      n.condition.kind === 'previous-status'
        ? !Number.isInteger(n.condition.status) ||
          n.condition.status < 100 ||
          n.condition.status > 599
        : n.condition.status !== undefined
    )
      throw Error('Invalid condition status');
  }
  if (
    !ids.has(s.entry) ||
    s.nodes.some((n: ScenarioNode) => [n.onSuccess, n.onFailure].some((t) => t && !ids.has(t)))
  )
    throw Error('Missing entry/dangling edge;fix JSON first');
  return s;
}
export function renameScenarioNode(s: ScenarioForm, old: string, next: string): ScenarioForm {
  if (
    !/^[A-Za-z][A-Za-z0-9_-]{0,99}$/.test(next) ||
    s.nodes.some((n) => n.id === next && n.id !== old)
  )
    throw Error('Use a distinct plain node ID');
  return {
    ...s,
    ...(s.layout
      ? {
          layout: Object.fromEntries(
            Object.entries(s.layout).map(([id, p]) => [id === old ? next : id, p]),
          ),
        }
      : {}),
    entry: s.entry === old ? next : s.entry,
    nodes: s.nodes.map((n) => ({
      ...n,
      id: n.id === old ? next : n.id,
      onSuccess: n.onSuccess === old ? next : n.onSuccess,
      onFailure: n.onFailure === old ? next : n.onFailure,
      ...(n.predicate
        ? {
            predicate: {
              ...n.predicate,
              source: n.predicate.source === old ? next : n.predicate.source,
            },
          }
        : {}),
      ...(n.bindings
        ? {
            bindings: n.bindings.map((b) => ({ ...b, source: b.source === old ? next : b.source })),
          }
        : {}),
    })),
  };
}
export function removeScenarioNode(s: ScenarioForm, id: string): ScenarioForm {
  if (
    s.nodes.length === 1 ||
    s.entry === id ||
    s.nodes.some(
      (n) =>
        n.id !== id &&
        ([n.onSuccess, n.onFailure].includes(id) ||
          n.predicate?.source === id ||
          n.bindings?.some((b) => b.source === id)),
    )
  )
    throw Error('Change entry and incoming edges before removing this node');
  return {
    ...s,
    ...(s.layout
      ? { layout: Object.fromEntries(Object.entries(s.layout).filter(([key]) => key !== id)) }
      : {}),
    nodes: s.nodes.filter((n) => n.id !== id),
  };
}

export function upgradeScenario(s: ScenarioForm): ScenarioForm {
  if (s.version === 1 && s.nodes.some((n) => n.condition.kind !== 'always'))
    throw Error(
      'Convert previous-result conditions explicitly before adding typed nodes. Original definition unchanged.',
    );
  return s.version === 2
    ? s
    : { ...s, version: 2, nodes: s.nodes.map((n) => ({ ...n, type: 'request', bindings: [] })) };
}
function typedForm(text: string): ScenarioForm {
  if (text.length > 65536) throw Error('Definition exceeds64KB');
  const s = JSON.parse(text);
  if (
    !s ||
    Object.keys(s).some(
      (k) => !['version', 'name', 'entry', 'maxSteps', 'nodes', 'layout'].includes(k),
    ) ||
    typeof s.name !== 'string' ||
    !s.name.trim() ||
    s.name.length > 200 ||
    !Number.isInteger(s.maxSteps) ||
    s.maxSteps < 1 ||
    s.maxSteps > 500 ||
    !Array.isArray(s.nodes) ||
    !s.nodes.length ||
    s.nodes.length > 100
  )
    throw Error('Invalid typed graph');
  const ids = new Set<string>();
  for (const n of s.nodes) {
    if (
      !n ||
      Object.keys(n).some(
        (k) =>
          ![
            'id',
            'type',
            'requestId',
            'repeat',
            'retries',
            'delayMs',
            'onSuccess',
            'onFailure',
            'condition',
            'predicate',
            'bindings',
            'maxAttempts',
            'waitMs',
            'timeoutMs',
            'stopState',
          ].includes(k),
      ) ||
      typeof n.id !== 'string' ||
      !/^[A-Za-z][A-Za-z0-9_-]{0,99}$/.test(n.id) ||
      ids.has(n.id) ||
      !['request', 'poll', 'assert', 'if', 'stop'].includes(n.type) ||
      typeof n.onSuccess !== 'string' ||
      typeof n.onFailure !== 'string'
    )
      throw Error('Invalid typed node');
    ids.add(n.id);
    if (['request', 'poll'].includes(n.type)) {
      if (typeof n.requestId !== 'string' || !Array.isArray(n.bindings) || n.bindings.length > 30)
        throw Error('Invalid typed request');
      for (const [k, min, max] of [
        ['repeat', 1, 20],
        ['retries', 0, 3],
        ['delayMs', 0, 10000],
      ] as const)
        if (!Number.isInteger(n[k]) || n[k] < min || n[k] > max)
          throw Error('Invalid typed request bounds');
      for (const b of n.bindings)
        if (
          !b ||
          Object.keys(b).some(
            (k) => !['source', 'pointer', 'target', 'key', 'prefix'].includes(k),
          ) ||
          typeof b.source !== 'string' ||
          typeof b.pointer !== 'string' ||
          !['header', 'query', 'body', 'path'].includes(b.target) ||
          typeof b.key !== 'string' ||
          !/^[A-Za-z][A-Za-z0-9_-]{0,99}$/.test(b.key) ||
          typeof b.prefix !== 'string'
        )
          throw Error('Invalid binding');
    }
    if (['assert', 'if', 'poll'].includes(n.type)) {
      const p = n.predicate;
      if (
        !p ||
        Object.keys(p).some((k) => !['source', 'pointer', 'operator', 'expected'].includes(k)) ||
        typeof p.source !== 'string' ||
        typeof p.pointer !== 'string' ||
        !['equals', 'notEquals', 'exists', 'greaterThan', 'lessThan'].includes(p.operator) ||
        !('expected' in p) ||
        (p.expected !== null && !['string', 'number', 'boolean'].includes(typeof p.expected))
      )
        throw Error('Invalid typed predicate');
    }
    if (n.type === 'poll')
      for (const [k, min, max] of [
        ['maxAttempts', 1, 100],
        ['waitMs', 0, 10000],
        ['timeoutMs', 100, 300000],
      ] as const)
        if (!Number.isInteger(n[k]) || n[k] < min || n[k] > max) throw Error('Invalid poll bounds');
    if (
      n.type === 'stop' &&
      (!['passed', 'failed'].includes(n.stopState) || n.onSuccess || n.onFailure)
    )
      throw Error('Invalid stop');
  }
  if (
    !ids.has(s.entry) ||
    s.nodes.some((n: ScenarioNode) => [n.onSuccess, n.onFailure].some((t) => t && !ids.has(t)))
  )
    throw Error('Missing entry/route');
  return s;
}

function validateLayout(s: any) {
  if (s.layout === undefined) return;
  if (
    !s.layout ||
    typeof s.layout !== 'object' ||
    Array.isArray(s.layout) ||
    Object.keys(s.layout).length > 100
  )
    throw Error('Invalid layout');
  for (const [id, p] of Object.entries(s.layout) as [string, any][]) {
    if (
      !s.nodes?.some((n: any) => n.id === id) ||
      !p ||
      Object.keys(p).some((k) => !['x', 'y'].includes(k)) ||
      !Number.isInteger(p.x) ||
      p.x < 20 ||
      p.x > 5000 ||
      !Number.isInteger(p.y) ||
      p.y < 50 ||
      p.y > 10000
    )
      throw Error('Invalid node position');
  }
}
