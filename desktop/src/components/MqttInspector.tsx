import { useState, useEffect, useRef } from 'react';
import { command } from '../lib/bridge';
type Review = {
  id: string;
  expiresAt: number;
  endpoint: string;
  topic: string;
  payload: string;
  effect: string;
};
export function MqttInspector({ onReview }: { onReview?: () => void }) {
  const [username, setUsername] = useState(''),
    [password, setPassword] = useState('');
  const [qos, setQos] = useState(0),
    [endpoint, setEndpoint] = useState('mqtt://127.0.0.1:1883'),
    [topic, setTopic] = useState(''),
    [payload, setPayload] = useState(''),
    [review, setReview] = useState<Review | null>(null),
    [approved, setApproved] = useState(false),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState('');
  const alive = useRef(true),
    revision = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void command('mqtt_cancel').catch(() => {});
      void command('mqtt_decline').catch(() => {});
      void command('set_secret', { key: 'mqtt:publish:password', value: '' }).catch(() => {});
    };
  }, []);
  const changed = () => {
    revision.current++;
    setReview(null);
    setApproved(false);
    setResult('');
    void command('mqtt_decline').catch(() => {});
  };
  return (
    <section className="info-box mqtt-inspector">
      <h3>MQTT single-publish inspector</h3>
      <p>
        MQTT3.1.1 clean-session QoS0 or QoS1,retain=false. Explicit exact review per publish,one
        short connection. No publish-side subscribe/listen/session persistence/retry. Optional
        username/password authentication uses a separate session password; the exact review shows
        username and credential disclosure but never password. Remote broker requires mqtts TLS.
        QoS0 write is not delivery confirmation. QoS1 waits for matching broker PUBACK, not
        subscriber delivery. No automatic resend after timeout/disconnect: broker acceptance may be
        unknown. Broker/subscribers see exact topic/payload and may incur costs. Inputs stay in this
        view only,never ordinary workspace save/export or AI context.
      </p>
      <label>
        Broker
        <input
          aria-label="MQTT endpoint"
          value={endpoint}
          disabled={busy}
          onChange={(e) => {
            changed();
            setEndpoint(e.target.value);
          }}
        />
      </label>
      <label>
        Optional broker username
        <input
          aria-label="MQTT publish username"
          disabled={busy}
          value={username}
          onChange={(e) => {
            changed();
            setUsername(e.target.value);
          }}
        />
      </label>
      <label>
        Broker password (session)
        <input
          aria-label="MQTT publish password"
          type="password"
          autoComplete="off"
          disabled={busy || !username}
          value={password}
          onChange={(e) => {
            changed();
            setPassword(e.target.value);
          }}
        />
      </label>
      <label>
        Publish QoS
        <select
          aria-label="MQTT QoS"
          value={qos}
          disabled={busy}
          onChange={(e) => {
            changed();
            setQos(Number(e.target.value));
          }}
        >
          <option value="0">QoS0 - write only</option>
          <option value="1">QoS1 - wait for broker PUBACK, no retry</option>
        </select>
      </label>
      <label>
        Literal topic
        <input
          aria-label="MQTT topic"
          value={topic}
          disabled={busy}
          onChange={(e) => {
            changed();
            setTopic(e.target.value);
          }}
        />
      </label>
      <label>
        UTF-8 payload
        <textarea
          aria-label="MQTT payload"
          value={payload}
          disabled={busy}
          onChange={(e) => {
            changed();
            setPayload(e.target.value);
          }}
        />
      </label>
      <button
        disabled={busy}
        onClick={async () => {
          const r = ++revision.current;
          setBusy(true);
          setReview(null);
          setApproved(false);
          try {
            await command('set_secret', { key: 'mqtt:publish:password', value: password });
            const next = await command<Review>('mqtt_prepare', {
              endpoint,
              topic,
              payload,
              qos,
              username,
            });
            if (alive.current && r === revision.current) {
              setReview(next);
              onReview?.();
            }
          } catch (error) {
            if (alive.current) setResult(String(error));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Review exact MQTT publish
      </button>
      {review && (
        <>
          <label>
            Exact MQTT disclosure
            <textarea readOnly aria-label="MQTT review" value={JSON.stringify(review, null, 2)} />
          </label>
          <label>
            <input
              aria-label="Approve MQTT publish"
              type="checkbox"
              checked={approved}
              disabled={busy}
              onChange={(e) => setApproved(e.target.checked)}
            />
            I approve this exact publish and its effects/costs,including disclosure to
            broker/subscribers.
          </label>
          <button
            disabled={busy || !approved}
            onClick={async () => {
              const id = review.id;
              setReview(null);
              setApproved(false);
              setBusy(true);
              try {
                const report = await command('mqtt_send', { id, approved: true });
                if (alive.current) setResult(JSON.stringify(report, null, 2));
              } catch (error) {
                if (alive.current) setResult(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Send reviewed MQTT publish
          </button>
          <button disabled={busy} onClick={changed}>
            Decline MQTT publish
          </button>
        </>
      )}
      {busy && (
        <button onClick={() => command('mqtt_cancel').catch(() => {})}>
          Cancel MQTT connection
        </button>
      )}
      {result && <textarea readOnly aria-label="MQTT result" value={result} />}
    </section>
  );
}
