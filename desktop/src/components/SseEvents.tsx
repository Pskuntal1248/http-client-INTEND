import React, { useMemo, useState } from 'react';
export type StreamEvent = { type: string; id: string; data: string; complete: boolean };
export function parseSsePreview(chunks: string[]): StreamEvent[] {
  const raw = chunks.join('').replace(/^\uFEFF/, ''),
    lines = raw.split(/\r\n|\r|\n/),
    out: StreamEvent[] = [];
  if (/[\r\n]$/.test(raw)) lines.pop();
  let type = 'message',
    id = '',
    data: string[] = [];
  const emit = (complete: boolean) => {
    if (data.length) out.push({ type, id, data: data.join('\n'), complete });
    type = 'message';
    data = [];
  };
  for (const line of lines) {
    if (!line) {
      emit(true);
      continue;
    }
    if (line.startsWith(':')) continue;
    const colon = line.indexOf(':'),
      field = colon < 0 ? line : line.slice(0, colon),
      value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
    if (field === 'data') data.push(value);
    if (field === 'event') type = value || 'message';
    if (field === 'id' && !value.includes('\0')) id = value;
  }
  emit(false);
  return out;
}
export function SseEvents({
  chunks,
  query,
  active,
}: {
  chunks: string[];
  query: string;
  active: boolean;
}) {
  const events = useMemo(() => parseSsePreview(chunks), [chunks]),
    [selected, setSelected] = useState(0),
    [raw, setRaw] = useState(false);
  const chosen = events[Math.min(selected, Math.max(0, events.length - 1))];
  const filtered = events
    .map((e, index) => ({ ...e, index }))
    .filter((e) =>
      (e.type + ' ' + e.id + ' ' + e.data).toLowerCase().includes(query.toLowerCase()),
    );
  const pretty = (text: string) => {
    try {
      return JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      return text;
    }
  };
  return (
    <div className="sse-inspector">
      <div className="sse-summary">
        <span>
          {active ? 'Listening' : 'Session closed'} · {events.length} received event
          {events.length === 1 ? '' : 's'}
        </span>
        <button aria-pressed={raw} onClick={() => setRaw(!raw)}>
          {raw ? 'Event list' : 'Raw stream'}
        </button>
      </div>
      {raw ? (
        <pre className="stream-output">{chunks.join('')}</pre>
      ) : (
        <>
          <table className="sse-events">
            <thead>
              <tr>
                <th>Event</th>
                <th>ID</th>
                <th>Data</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.index} className={selected === e.index ? 'selected' : ''}>
                  <td>
                    <button
                      aria-label={'Inspect event ' + (e.index + 1)}
                      onClick={() => setSelected(e.index)}
                    >
                      {e.type}
                      {!e.complete ? ' · partial' : ''}
                    </button>
                  </td>
                  <td>{e.id || '—'}</td>
                  <td>{e.data.slice(0, 160)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && (
            <p className="muted">
              {events.length
                ? 'No events match this search.'
                : 'Waiting for event data. Comment-only heartbeats do not create event rows.'}
            </p>
          )}
          {chosen && filtered.some((e) => e.index === Math.min(selected, events.length - 1)) && (
            <section className="sse-payload">
              <h4>
                {chosen.type} <span>{chosen.id}</span>
              </h4>
              <pre aria-label="Selected event payload">{pretty(chosen.data)}</pre>
            </section>
          )}
        </>
      )}
    </div>
  );
}
