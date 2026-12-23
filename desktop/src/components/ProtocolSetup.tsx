import { useEffect, useMemo, useState } from 'react';
import { Braces, Cable, Plus, Radio, SlidersHorizontal, X } from 'lucide-react';
import { command } from '../lib/bridge';
import { formatJsonBody } from '../lib/format-json-body';

export function requestObject(body: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(body.trim() || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value))
      return value as Record<string, unknown>;
  } catch {
    // Keep the raw editor available so the user can repair the draft.
  }
}

type Subscription = { topic: string; qos?: number };
const mqttFields = ['subscriptions', 'clientId', 'keepAliveSeconds'];
const socketFields = ['events', 'path'];
const reservedSocketEvents = new Set([
  'connect',
  'connect_error',
  'disconnect',
  'disconnecting',
  'newListener',
  'removeListener',
]);

function topicIssue(topic: string) {
  if (!topic || topic.includes('\0')) return 'Enter a topic filter.';
  const parts = topic.split('/');
  if (parts.some((part) => part.includes('+') && part !== '+'))
    return 'Use + as a whole topic level.';
  if (
    parts.some((part, index) => part.includes('#') && (part !== '#' || index !== parts.length - 1))
  )
    return 'Use # as the final topic level.';
  return '';
}

function eventIssue(event: string) {
  return /^[A-Za-z_][A-Za-z0-9_.:-]{0,99}$/.test(event) && !reservedSocketEvents.has(event)
    ? ''
    : 'Enter an application event name, such as message or order:updated.';
}

function isSubscription(value: unknown): value is Subscription {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    Object.keys(row).every((key) => key === 'topic' || key === 'qos') &&
    typeof row.topic === 'string' &&
    (row.qos === undefined || [0, 1, 2].includes(row.qos as number))
  );
}

export function SubscriptionSetup({
  protocol,
  body,
  onBody,
  raw,
}: {
  protocol: 'mqtt' | 'socketio';
  body: string;
  onBody: (body: string) => void;
  raw: React.ReactNode;
}) {
  const [showRaw, setShowRaw] = useState(false);
  const config = useMemo(() => requestObject(body), [body]);
  const mqtt = protocol === 'mqtt';
  const Icon = mqtt ? Radio : Cable;
  const topics = config?.subscriptions;
  const events = config?.events;
  const formSupported =
    config &&
    Object.keys(config).every((key) => (mqtt ? mqttFields : socketFields).includes(key)) &&
    (mqtt
      ? (topics === undefined || (Array.isArray(topics) && topics.every(isSubscription))) &&
        (config.clientId === undefined || typeof config.clientId === 'string') &&
        (config.keepAliveSeconds === undefined || Number.isSafeInteger(config.keepAliveSeconds))
      : (events === undefined ||
          (Array.isArray(events) && events.every((event) => typeof event === 'string'))) &&
        (config.path === undefined || typeof config.path === 'string'));
  const rawActive = showRaw || !formSupported;
  const save = (values: Record<string, unknown>) =>
    onBody(JSON.stringify({ ...config, ...values }, null, 2));
  const topicRows = (topics || []) as Subscription[];
  const eventRows = (events || []) as string[];

  return (
    <>
      <div className="protocol-view-toggle" aria-label="Configuration view">
        <button
          disabled={!formSupported}
          aria-pressed={!rawActive}
          onClick={() => setShowRaw(false)}
        >
          <SlidersHorizontal size={14} aria-hidden="true" /> Fields
        </button>
        <button aria-pressed={rawActive} onClick={() => setShowRaw(true)}>
          <Braces size={14} aria-hidden="true" /> JSON
        </button>
      </div>
      {rawActive ? (
        raw
      ) : (
        <section className="request-section subscription-setup">
          <h3 className="request-section-title">
            <Icon size={15} aria-hidden="true" />
            {mqtt ? 'Topic subscriptions' : 'Event subscriptions'}
          </h3>
          {!mqtt && (
            <label className="protocol-field">
              Engine.IO path
              <input
                value={String(config?.path ?? '')}
                placeholder="/socket.io/"
                onChange={(event) => save({ path: event.target.value || undefined })}
              />
            </label>
          )}
          {mqtt ? (
            <>
              {topicRows.map((row, index) => {
                const issue = topicIssue(row.topic);
                return (
                  <div className="subscription-item" key={index}>
                    <div className="subscription-row">
                      <input
                        aria-label={`Topic filter ${index + 1}`}
                        aria-invalid={!!issue || undefined}
                        value={row.topic}
                        placeholder="example/events"
                        onChange={(event) =>
                          save({
                            subscriptions: topicRows.map((item, i) =>
                              i === index ? { ...item, topic: event.target.value } : item,
                            ),
                          })
                        }
                      />
                      <select
                        aria-label={`QoS for topic ${index + 1}`}
                        value={row.qos ?? 0}
                        onChange={(event) =>
                          save({
                            subscriptions: topicRows.map((item, i) =>
                              i === index ? { ...item, qos: Number(event.target.value) } : item,
                            ),
                          })
                        }
                      >
                        {[0, 1, 2].map((qos) => (
                          <option key={qos} value={qos}>
                            QoS {qos}
                          </option>
                        ))}
                      </select>
                      <button
                        aria-label={`Remove topic ${index + 1}`}
                        onClick={() =>
                          save({ subscriptions: topicRows.filter((_, i) => i !== index) })
                        }
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>
                    {issue && <p className="request-field-error">{issue}</p>}
                  </div>
                );
              })}
              <button
                disabled={topicRows.length >= 100}
                onClick={() => save({ subscriptions: [...topicRows, { topic: '', qos: 0 }] })}
              >
                <Plus size={14} aria-hidden="true" /> Add topic
              </button>
              <details className="mqtt-session-fields">
                <summary>Client settings</summary>
                <div className="ai-settings-grid">
                  <label className="protocol-field">
                    Client ID
                    <input
                      value={String(config?.clientId ?? '')}
                      placeholder="Generated automatically"
                      onChange={(event) => save({ clientId: event.target.value || undefined })}
                    />
                  </label>
                  <label className="protocol-field">
                    Keep-alive seconds
                    <input
                      type="number"
                      min="10"
                      max="300"
                      placeholder="30"
                      value={String(config?.keepAliveSeconds ?? '')}
                      onChange={(event) =>
                        save({
                          keepAliveSeconds: event.target.value
                            ? Number(event.target.value)
                            : undefined,
                        })
                      }
                    />
                  </label>
                </div>
              </details>
            </>
          ) : (
            <>
              {eventRows.map((eventName, index) => {
                const issue = eventIssue(eventName);
                return (
                  <div className="subscription-item" key={index}>
                    <div className="subscription-row">
                      <input
                        aria-label={`Event name ${index + 1}`}
                        aria-invalid={!!issue || undefined}
                        value={eventName}
                        placeholder="message"
                        onChange={(event) =>
                          save({
                            events: eventRows.map((name, i) =>
                              i === index ? event.target.value : name,
                            ),
                          })
                        }
                      />
                      <button
                        aria-label={`Remove event ${index + 1}`}
                        onClick={() => save({ events: eventRows.filter((_, i) => i !== index) })}
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>
                    {issue && <p className="request-field-error">{issue}</p>}
                  </div>
                );
              })}
              <button
                disabled={eventRows.length >= 100}
                onClick={() => save({ events: [...eventRows, ''] })}
              >
                <Plus size={14} aria-hidden="true" /> Add event
              </button>
            </>
          )}
        </section>
      )}
    </>
  );
}

type GrpcMethod = { name: string; clientStreaming: boolean; serverStreaming: boolean };

export function GrpcRequestMethod({
  body,
  onBody,
}: {
  body: string;
  onBody: (body: string) => void;
}) {
  const config = useMemo(() => requestObject(body), [body]);
  const descriptor = typeof config?.descriptorSet === 'string' ? config.descriptorSet : '';
  const [info, setInfo] = useState<{
    descriptor: string;
    methods?: GrpcMethod[];
    error?: string;
  }>();
  const [issue, setIssue] = useState('');
  useEffect(() => {
    if (!descriptor) return;
    let active = true;
    command<{ methods: GrpcMethod[] }>('grpc_inspect', { descriptor }).then(
      ({ methods }) => {
        if (active) setInfo({ descriptor, methods });
      },
      (error) => {
        if (active) setInfo({ descriptor, error: String(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [descriptor]);
  if (!descriptor) return null;
  const result = info?.descriptor === descriptor ? info : undefined;
  const service = typeof config?.service === 'string' ? config.service : '';
  const method = typeof config?.method === 'string' ? config.method : '';
  const services = [...new Set(result?.methods?.map((entry) => entry.name.split('/')[0]))];
  const methods = result?.methods?.filter((entry) => entry.name.startsWith(service + '/')) || [];
  const activeMethod = methods.find((entry) => entry.name === service + '/' + method);
  const write = (nextService: string, nextMethod: string) => {
    try {
      let formatted = formatJsonBody(body);
      for (const [field, value] of Object.entries({ service: nextService, method: nextMethod })) {
        const fields = [...formatted.matchAll(/^  ("(?:[^"\\]|\\.)*"): (.*)$/gm)].filter(
          (entry) => JSON.parse(entry[1]) === field,
        );
        if (fields.length > 1 || (fields[0] && /^[{\[]/.test(fields[0][2])))
          throw Error('Fix the service and method fields in JSON before using the picker.');
        const replacement = `  ${JSON.stringify(field)}: ${JSON.stringify(value)}`;
        const previous = fields[0];
        formatted = previous
          ? formatted.slice(0, previous.index) +
            replacement +
            (previous[2].endsWith(',') ? ',' : '') +
            formatted.slice(previous.index + previous[0].length)
          : formatted.replace('{\n', '{\n' + replacement + ',\n');
      }
      setIssue('');
      onBody(formatted);
    } catch (error) {
      setIssue(String(error));
    }
  };
  return (
    <section className="request-section grpc-method-picker">
      <h3 className="request-section-title">
        <Cable size={15} aria-hidden="true" />
        Service and method
      </h3>
      {result?.error || issue ? (
        <p className="request-field-error" role="alert">
          {issue || result?.error}
        </p>
      ) : (
        !result && <small role="status">Reading descriptor…</small>
      )}
      {result?.methods && (
        <div className="ai-settings-grid">
          <label className="protocol-field">
            Service
            <select
              aria-label="gRPC service"
              value={services.includes(service) ? service : ''}
              onChange={(event) => write(event.target.value, '')}
            >
              <option value="">Choose service</option>
              {services.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="protocol-field">
            Method
            <select
              aria-label="gRPC method"
              value={activeMethod?.name || ''}
              disabled={!methods.length}
              onChange={(event) => write(service, event.target.value.split('/')[1] || '')}
            >
              <option value="">Choose method</option>
              {methods.map((entry) => (
                <option key={entry.name} value={entry.name}>
                  {entry.name.split('/')[1]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {activeMethod && (
        <p className="request-section-note">
          {activeMethod.clientStreaming
            ? activeMethod.serverStreaming
              ? 'Bidirectional stream · JSON array'
              : 'Client stream · JSON array'
            : activeMethod.serverStreaming
              ? 'Server stream · JSON object'
              : 'Unary · JSON object'}
        </p>
      )}
    </section>
  );
}
