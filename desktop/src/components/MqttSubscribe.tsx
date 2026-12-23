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
export function MqttSubscribe({ onReview }: { onReview: () => void }) {
  const [qos, setQos] = useState(0);
  const [username, setUsername] = useState(''),
    [password, setPassword] = useState('');
  const [waitSeconds, setWaitSeconds] = useState(5),
    [endpoint, setEndpoint] = useState('mqtt://127.0.0.1:1883'),
    [topic, setTopic] = useState(''),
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
      void command('mqtt_sub_cancel').catch(() => {});
      void command('mqtt_sub_decline').catch(() => {});
      void command('set_secret', { key: 'mqtt:subscribe:password', value: '' }).catch(() => {});
    };
  }, []);
  const changed = () => {
    revision.current++;
    setReview(null);
    setApproved(false);
    setResult('');
    void command('mqtt_sub_decline').catch(() => {});
  };
  return (
    <section className="info-box mqtt-inspector">
      <h3>MQTT one-message subscription</h3>
      <p>
        One literal-topic MQTT3.1.1 QoS0/1 subscription,clean-session. Receives at most one UTF8
        message up to64KB or bounded1..10s wait,then disconnects. Private/untrusted/retained message
        may arrive immediately. QoS1 receives one packet and writes matching PUBACK,not
        business-processing guarantee. Duplicate flag reported,no automatic dedup. No
        publish/wildcards/backgroundlisten/retry. RemoteTLSrequired. Broker may charge.
        Inputs/results not saved/shared withAI.
      </p>
      <label>
        Broker
        <input
          aria-label="MQTT subscription endpoint"
          value={endpoint}
          disabled={busy}
          onChange={(e) => {
            changed();
            setEndpoint(e.target.value);
          }}
        />
      </label>
      <label>
        Wait after SUBACK (seconds)
        <input
          aria-label="MQTT subscription wait"
          type="number"
          min="1"
          max="10"
          disabled={busy}
          value={waitSeconds}
          onChange={(e) => {
            changed();
            setWaitSeconds(Number(e.target.value));
          }}
        />
      </label>
      <label>
        Literal topic
        <input
          aria-label="MQTT subscription topic"
          value={topic}
          disabled={busy}
          onChange={(e) => {
            changed();
            setTopic(e.target.value);
          }}
        />
      </label>
      <label>
        Maximum subscription QoS
        <select
          aria-label="MQTT subscription QoS"
          value={qos}
          disabled={busy}
          onChange={(e) => {
            changed();
            setQos(Number(e.target.value));
          }}
        >
          <option value={0}>QoS0</option>
          <option value={1}>QoS1 (one receipt +PUBACK)</option>
        </select>
      </label>
      <label>
        Optional subscription username
        <input
          aria-label="MQTT subscription username"
          value={username}
          disabled={busy}
          onChange={(e) => {
            changed();
            setUsername(e.target.value);
          }}
        />
      </label>
      <label>
        Session subscription password
        <input
          aria-label="MQTT subscription password"
          type="password"
          autoComplete="off"
          value={password}
          disabled={busy}
          onChange={(e) => {
            changed();
            setPassword(e.target.value);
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
            await command('set_secret', { key: 'mqtt:subscribe:password', value: password });
            const next = await command<Review>('mqtt_sub_prepare', {
              endpoint,
              topic,
              waitSeconds,
              username,
              qos,
            });
            if (alive.current && r === revision.current) {
              setReview(next);
              onReview();
            }
          } catch (error) {
            if (alive.current) setResult(String(error));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Review exact MQTT subscription
      </button>
      {review && (
        <>
          <label>
            Exact MQTT disclosure
            <textarea
              readOnly
              aria-label="MQTT subscription review"
              value={JSON.stringify(review, null, 2)}
            />
          </label>
          <label>
            <input
              aria-label="Approve MQTT subscription"
              type="checkbox"
              checked={approved}
              disabled={busy}
              onChange={(e) => setApproved(e.target.checked)}
            />
            I approve this exact subscription,private message receipt and broker costs.
          </label>
          <button
            disabled={busy || !approved}
            onClick={async () => {
              const id = review.id;
              setReview(null);
              setApproved(false);
              setBusy(true);
              try {
                const report = await command('mqtt_sub_receive', { id, approved: true });
                if (alive.current) setResult(JSON.stringify(report, null, 2));
              } catch (error) {
                if (alive.current) setResult(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Start reviewed MQTT subscription
          </button>
          <button disabled={busy} onClick={changed}>
            Decline MQTT subscription
          </button>
        </>
      )}
      {busy && (
        <button onClick={() => command('mqtt_sub_cancel').catch(() => {})}>
          Cancel MQTT connection
        </button>
      )}
      {result && <textarea readOnly aria-label="MQTT subscription result" value={result} />}
    </section>
  );
}
