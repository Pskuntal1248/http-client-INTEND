import { useState, useEffect, useRef } from 'react';
import { command } from '../lib/bridge';
type Review = {
  id: string;
  expiresAt: number;
  endpoint: string;
  event: string;
  arguments: unknown[];
  effect: string;
};
export function SocketIoInspector() {
  const [namespace, setNamespace] = useState('/');
  const [ack, setAck] = useState(false);
  const [endpoint, setEndpoint] = useState('ws://127.0.0.1:3000/socket.io/'),
    [event, setEvent] = useState(''),
    [argumentsText, setArgumentsText] = useState('[]'),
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
      void command('socketio_cancel').catch(() => {});
      void command('socketio_decline').catch(() => {});
    };
  }, []);
  const changed = () => {
    revision.current++;
    setReview(null);
    setApproved(false);
    setResult('');
    void command('socketio_decline').catch(() => {});
  };
  return (
    <section className="info-box socketio-inspector">
      <h3>Socket.IO single-event inspector</h3>
      <p>
        Socket.IO5 over Engine.IO4 WebSocket only,explicit literal namespace. One JSON event,no
        auth/binary/polling/reconnect/listening. Namespace can route to different server handlers or
        recipients; review it. Remote server requires wss. Optional acknowledgement waits5seconds
        for matching ID/JSON array. Matching acknowledgement is untrusted server data,not business
        success. Timeout means acceptance unknown,manual resend may duplicate effects. Event written
        alone is not delivery/execution confirmation. Inputs stay in this view only,not ordinary
        saves or AI context.
      </p>
      <label>
        Server WebSocket path
        <input
          aria-label="Socket.IO endpoint"
          value={endpoint}
          disabled={busy}
          onChange={(e) => {
            changed();
            setEndpoint(e.target.value);
          }}
        />
      </label>
      <label>
        Namespace
        <input
          aria-label="Socket.IO namespace"
          value={namespace}
          disabled={busy}
          onChange={(e) => {
            changed();
            setNamespace(e.target.value);
          }}
        />
      </label>
      <label>
        Event name
        <input
          aria-label="Socket.IO event"
          value={event}
          disabled={busy}
          onChange={(e) => {
            changed();
            setEvent(e.target.value);
          }}
        />
      </label>
      <label>
        JSON arguments array
        <textarea
          aria-label="Socket.IO arguments"
          value={argumentsText}
          disabled={busy}
          onChange={(e) => {
            changed();
            setArgumentsText(e.target.value);
          }}
        />
      </label>
      <label>
        <input
          aria-label="Request Socket.IO acknowledgement"
          type="checkbox"
          checked={ack}
          disabled={busy}
          onChange={(e) => {
            changed();
            setAck(e.target.checked);
          }}
        />
        Request one matching acknowledgement (5seconds)
      </label>
      <button
        disabled={busy}
        onClick={async () => {
          const r = ++revision.current;
          setBusy(true);
          setReview(null);
          setApproved(false);
          try {
            const next = await command<Review>('socketio_prepare', {
              endpoint,
              namespace,
              event,
              arguments: JSON.parse(argumentsText),
              acknowledgement: ack,
            });
            if (alive.current && r === revision.current) setReview(next);
          } catch (error) {
            if (alive.current) setResult(String(error));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Review exact Socket.IO event
      </button>
      {review && (
        <>
          <label>
            Exact Socket.IO disclosure
            <textarea
              readOnly
              aria-label="Socket.IO review"
              value={JSON.stringify(review, null, 2)}
            />
          </label>
          <label>
            <input
              aria-label="Approve Socket.IO event"
              type="checkbox"
              checked={approved}
              disabled={busy}
              onChange={(e) => setApproved(e.target.checked)}
            />
            I approve this exact event and its effects/costs,including disclosure to
            server/recipients.
          </label>
          <button
            disabled={busy || !approved}
            onClick={async () => {
              const id = review.id;
              setReview(null);
              setApproved(false);
              setBusy(true);
              try {
                const report = await command('socketio_send', { id, approved: true });
                if (alive.current) setResult(JSON.stringify(report, null, 2));
              } catch (error) {
                if (alive.current) setResult(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Send reviewed Socket.IO event
          </button>
          <button disabled={busy} onClick={changed}>
            Decline Socket.IO event
          </button>
        </>
      )}
      {busy && (
        <button onClick={() => command('socketio_cancel').catch(() => {})}>
          Cancel Socket.IO connection
        </button>
      )}
      {result && <textarea readOnly aria-label="Socket.IO result" value={result} />}
    </section>
  );
}
