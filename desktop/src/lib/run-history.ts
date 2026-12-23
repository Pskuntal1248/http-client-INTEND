import { Run } from '../types';
export type HistoryEntry = {
  id: string;
  requestId: string;
  name: string;
  startedAt: number;
  state: string;
  status: number;
  elapsedMs: number;
  bytes: number;
};
export function rememberRun(history: HistoryEntry[], run: Run, name: string): HistoryEntry[] {
  return [
    {
      id: run.id,
      requestId: run.requestId,
      name: run.requestName || name,
      startedAt: run.startedAt || Date.now(),
      state: run.state,
      status: run.status,
      elapsedMs: run.elapsedMs,
      bytes: run.bytes,
    },
    ...history.filter((x) => x.id !== run.id),
  ]
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, 100);
}
export function historyGroup(timestamp: number, now = new Date()): string {
  const date = new Date(timestamp),
    today = new Date(now.getFullYear(), now.getMonth(), now.getDate()),
    yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date >= today) return 'Today';
  if (date >= yesterday) return 'Yesterday';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function retainResponse(current: Record<string, Run>, run: Run): Record<string, Run> {
  const next = { ...current, [run.requestId]: run };
  let bytes = Object.values(next).reduce(
    (n, r) =>
      n +
      Math.max(r.bytes || 0, (r.body || '').length) +
      (r.grpcMetadataBytes || 0) +
      (r.imagePreview?.length || 0) * 2 +
      (r.events || []).reduce((sum, event) => sum + event.length * 2, 0),
    0,
  );
  for (const r of Object.values(next).sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0))) {
    if (bytes <= 8 * 1024 * 1024) break;
    if (r.id === run.id || ['running', 'connecting'].includes(r.state)) continue;
    bytes -=
      Math.max(r.bytes || 0, (r.body || '').length) +
      (r.grpcMetadataBytes || 0) +
      (r.imagePreview?.length || 0) * 2 +
      (r.events || []).reduce((sum, event) => sum + event.length * 2, 0);
    delete next[r.requestId];
  }
  return next;
}
