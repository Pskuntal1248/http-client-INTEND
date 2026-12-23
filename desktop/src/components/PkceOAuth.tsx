import { useEffect, useRef, useState } from 'react';
import { command } from '../lib/bridge';
type Flow = { id: string; authorizationUrl: string; redirectUri?: string; loopback?: boolean };
export function PkceOAuth({
  requestId,
  clientId,
  tokenEndpoint,
  authorizationEndpoint = '',
  scope,
  onReady,
}: {
  requestId: string;
  clientId: string;
  tokenEndpoint: string;
  authorizationEndpoint?: string;
  scope: string;
  onReady: () => void;
}) {
  const [loopback, setLoopback] = useState(false),
    [received, setReceived] = useState(false),
    [review, setReview] = useState(false),
    [auth, setAuth] = useState(authorizationEndpoint),
    [redirect, setRedirect] = useState(''),
    [callback, setCallback] = useState(''),
    [flow, setFlow] = useState<Flow | null>(null),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const current = useRef(flow),
    alive = useRef(true),
    version = useRef(0);
  current.current = flow;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (current.current) void command('pkce_cancel', { id: current.current.id }).catch(() => {});
    };
  }, []);
  useEffect(() => {
    version.current++;
    if (current.current) void command('pkce_cancel', { id: current.current.id }).catch(() => {});
    setFlow(null);
    setReview(false);
    setCallback('');
    setNotice('');
  }, [requestId, clientId, tokenEndpoint, scope, auth, redirect, loopback]);
  useEffect(() => {
    if (!flow?.loopback) return;
    let live = true;
    const t = setInterval(() => {
      command<{ received: boolean; note: string }>('pkce_loopback_poll', { id: flow.id })
        .then((r) => {
          if (live) {
            setReceived(r.received);
            if (r.received) setNotice(r.note);
          }
        })
        .catch(() => {});
    }, 1000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [flow]);
  return (
    <section className="info-box device-oauth pkce-oauth">
      <h3>OAuth authorization code + PKCE (public client)</h3>
      <p>
        S256 only,10-minute session. Manual callback or optional127.0.0.1 loopback capture. No
        client secret,discovery or automatic browser opening/token exchange. Loopback uses ephemeral
        port/random path;provider must support registered loopback redirect. HTTPS endpoints, except
        local development. No endpoint queries/custom schemes/fragments/custom parameters. Local
        listener capture does not verify provider identity;state and exact loopback path/host are
        checked. URL preparation is local only. Verify provider, app and scope before opening it
        yourself. Callback contains a private one-use code: never save/share it. Refresh token is
        discarded.
      </p>
      <label>
        Authorization endpoint
        <input
          aria-label="PKCE authorization endpoint"
          disabled={busy}
          value={auth}
          onChange={(e) => setAuth(e.target.value)}
        />
      </label>
      <label>
        <input
          aria-label="Capture PKCE callback locally"
          type="checkbox"
          disabled={busy}
          checked={loopback}
          onChange={(e) => {
            setReceived(false);
            setLoopback(e.target.checked);
          }}
        />
        Capture callback on local loopback listener
      </label>
      <label>
        Registered redirect URI
        <input
          aria-label="PKCE redirect URI"
          disabled={busy || loopback}
          value={redirect}
          onChange={(e) => setRedirect(e.target.value)}
        />
      </label>
      <button
        disabled={busy}
        onClick={async () => {
          const v = version.current;
          setBusy(true);
          try {
            if (flow) await command('pkce_cancel', { id: flow.id });
            const result = await command<Flow>(loopback ? 'pkce_loopback_start' : 'pkce_start', {
              requestId,
              clientId,
              tokenEndpoint,
              scope,
              authorizationEndpoint: auth,
              redirectUri: redirect,
            });
            if (alive.current && v === version.current) {
              setReceived(false);
              setFlow(result);
              setNotice(
                result.loopback
                  ? 'Loopback listener ready. Register exact redirect below,verify provider/app/scope,then open URL yourself. No provider request sent.'
                  : 'URL prepared locally. No request sent. Verify provider/app/scope before opening yourself.',
              );
            } else void command('pkce_cancel', { id: result.id }).catch(() => {});
          } catch (e) {
            if (alive.current && v === version.current) setNotice(String(e));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Prepare PKCE URL locally
      </button>
      {flow && (
        <>
          <label>
            Authorization URL (verify before opening)
            <textarea aria-label="PKCE authorization URL" readOnly value={flow.authorizationUrl} />
          </label>
          {flow.loopback && (
            <p>
              Register exact redirect URI: {flow.redirectUri}. Callback state:{' '}
              {received ? 'received;review exchange explicitly' : 'waiting on127.0.0.1 only'}.
              Browser is not opened automatically.
            </p>
          )}
          {!flow.loopback && (
            <label>
              Full callback URL (private, session only)
              <textarea
                aria-label="PKCE callback URL"
                disabled={busy}
                value={callback}
                onChange={(e) => setCallback(e.target.value)}
              />
            </label>
          )}
          <button
            disabled={busy || (flow.loopback ? !received : !callback)}
            onClick={async () => {
              setReview(true);
            }}
          >
            Exchange PKCE code explicitly
          </button>
          {review && (
            <div className="modal-backdrop" role="dialog" aria-label="Review PKCE token exchange">
              <div className="modal">
                <h2>Review PKCE token exchange</h2>
                <p>
                  Maximum requests: 1 POST to {tokenEndpoint}. Client ID: {clientId}. Scope
                  requested: {scope || '(none)'}. Redirect URI: {flow.redirectUri || redirect}.
                </p>
                <p>
                  Sends captured authorization code and hidden S256 verifier,client ID and redirect.
                  No client secret,redirects,retries,API request or retained refresh token. Flow
                  consumed even if exchange fails. Provider terms/usage may apply. Local callback
                  capture is not provider identity verification.
                </p>
                <button
                  disabled={busy}
                  onClick={async () => {
                    setReview(false);
                    const v = version.current;
                    setBusy(true);
                    try {
                      const result = await command<{ state: string; note: string }>(
                        'pkce_complete',
                        {
                          id: flow.id,
                          callbackUrl: callback,
                          loopback: Boolean(flow.loopback),
                          approved: true,
                        },
                      );
                      if (alive.current && v === version.current) {
                        setNotice(result.state + ' ' + result.note);
                        setFlow(null);
                        setCallback('');
                        if (result.state === 'authorized') onReady();
                      }
                    } catch (e) {
                      if (alive.current && v === version.current) setNotice(String(e));
                    } finally {
                      if (alive.current) setBusy(false);
                    }
                  }}
                >
                  Exchange reviewed PKCE code once
                </button>
                <button disabled={busy} onClick={() => setReview(false)}>
                  Cancel token exchange review
                </button>
              </div>
            </div>
          )}
          <button
            disabled={busy}
            onClick={() => {
              void command('pkce_cancel', { id: flow.id });
              setFlow(null);
              setCallback('');
              setNotice('Local flow cancelled. No provider revocation sent.');
            }}
          >
            Cancel PKCE flow
          </button>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
