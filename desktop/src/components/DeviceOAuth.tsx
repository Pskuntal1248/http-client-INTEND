import { useState, useRef, useEffect } from 'react';
import { command } from '../lib/bridge';
type Flow = {
  id: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
  note: string;
};
export function DeviceOAuth({
  requestId,
  clientId,
  tokenEndpoint,
  scope,
  onReady,
}: {
  requestId: string;
  clientId: string;
  tokenEndpoint: string;
  scope: string;
  onReady: () => void;
}) {
  const [device, setDevice] = useState(''),
    [flow, setFlow] = useState<Flow | null>(null),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const alive = useRef(true),
    current = useRef<Flow | null>(null);
  current.current = flow;
  const signature = JSON.stringify({ requestId, clientId, tokenEndpoint, scope, device });
  const version = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (current.current)
        void command('device_oauth_cancel', { id: current.current.id }).catch(() => {});
    };
  }, []);
  useEffect(() => {
    version.current++;
    if (current.current)
      void command('device_oauth_cancel', { id: current.current.id }).catch(() => {});
    setFlow(null);
    setNotice('');
  }, [signature]);
  return (
    <section className="info-box device-oauth">
      <h3>OAuth device authorization (public client)</h3>
      <p>
        Manual RFC8628 flow,no client secret. Requires provider device endpoint and current client
        ID/token endpoint/scope above. No discovery/browser automation/automatic polling.
        Verification URI with query is outside this bounded subset. Provider-returned verification
        URI is untrusted data: confirm its domain/app/scope before opening it yourself. Tokens stay
        session-only;refresh intentionally not retained.
      </p>
      <label>
        Device authorization endpoint
        <input
          aria-label="OAuth device endpoint"
          value={device}
          disabled={busy}
          onChange={(e) => setDevice(e.target.value)}
        />
      </label>
      <button
        disabled={busy}
        onClick={async () => {
          if (
            !window.confirm(
              `Start device authorization? POST client ID ${clientId} and scope ${scope || '(none)'} to ${device}. Later manual token polls disclose device code/client ID to ${tokenEndpoint}. No API request or automatic polling.`,
            )
          )
            return;
          const v = version.current;
          setBusy(true);
          try {
            const result = await command<Flow>('device_oauth_start', {
              approved: true,
              requestId,
              deviceEndpoint: device,
              tokenEndpoint,
              clientId,
              scope,
            });
            if (alive.current && v === version.current) setFlow(result);
            else void command('device_oauth_cancel', { id: result.id }).catch(() => {});
          } catch (error) {
            if (alive.current && v === version.current) setNotice(String(error));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Start reviewed device authorization
      </button>
      {flow && (
        <>
          <label>
            Provider verification URI (not identity verified)
            <input aria-label="Device verification URI" readOnly value={flow.verificationUri} />
          </label>
          <label>
            User code
            <input aria-label="Device user code" readOnly value={flow.userCode} />
          </label>
          <p>
            Open that provider URI yourself. Expires in{flow.expiresIn}s from start; wait at least
            {flow.interval}s between manual polls. A slow-down response adds5s. Server enforces the
            interval.
          </p>
          <button
            disabled={busy}
            onClick={async () => {
              if (
                !window.confirm(
                  `Poll once at ${tokenEndpoint}? Device code/client ID disclosed to that endpoint;no automatic retry. Approve only after verifying provider app/scope.`,
                )
              )
                return;
              const v = version.current;
              setBusy(true);
              try {
                const result = await command<{ state: string; interval?: number; note?: string }>(
                  'device_oauth_poll',
                  { id: flow.id, approved: true },
                );
                if (alive.current && v === version.current) {
                  setNotice(result.state + ' ' + (result.note || ''));
                  if (result.state === 'authorized') {
                    setFlow(null);
                    onReady();
                  } else if (['pending', 'slow_down'].includes(result.state))
                    setFlow({ ...flow, interval: result.interval || flow.interval });
                  else setFlow(null);
                }
              } catch (error) {
                if (alive.current && v === version.current) setNotice(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Poll device authorization once
          </button>
          <button
            disabled={busy}
            onClick={() => {
              void command('device_oauth_cancel', { id: flow.id });
              setFlow(null);
              setNotice('Device authorization cancelled locally. No provider revocation sent.');
            }}
          >
            Cancel device authorization
          </button>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
