import { useState, useEffect, useRef } from 'react';
import { command } from '../lib/bridge';
import type { ApiRequest, Run } from '../types';
export function SessionCookies({
  request,
  run,
  onChange,
}: {
  request: ApiRequest;
  run?: Run;
  onChange: (enabled: boolean) => void;
}) {
  const [message, setMessage] = useState('Jar count not loaded.'),
    [busy, setBusy] = useState(false);
  const current = useRef(request);
  current.current = request;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const work = async (action: string) => {
    if (busy) return;
    const snapshot = request;
    setBusy(true);
    try {
      if (
        action === 'import_response_cookies' &&
        !window.confirm(
          'Import Set-Cookie fields from this completed response into private session memory? They may authenticate later requests to this exact origin and port. No request sent now. Review response headers first. Domain/Expires/unknown attributes refuse entire import.',
        )
      )
        return;
      if (
        action === 'clear_session_cookies' &&
        !window.confirm('Clear ALL session cookies for this project? No requests sent.')
      )
        return;
      const result = await command<{ count: number; note: string }>(action, {
        request,
        id: run?.id,
        expectedUrl: request.url,
      });
      const summary =
        action === 'clear_session_cookies'
          ? await command<{ count: number; note: string }>('session_cookie_summary')
          : result;
      if (alive.current && current.current === snapshot)
        setMessage(summary.count + ' cookies. ' + summary.note);
    } catch (error) {
      if (alive.current && current.current === snapshot) setMessage(String(error));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return (
    <section className="info-box">
      <h3>Session cookie jar (host-only subset)</h3>
      <p>
        No automatic capture. Import reviewed completed HTTP response cookies explicitly. Cookies
        are private in-memory, bound to exact scheme/host/port, and never in ordinary saves, exports
        or AI context. This is stricter than browser cookie matching, not a browser
        SameSite/third-party policy. Domain/Expires and unknown attributes refuse.100cookie/4KBeach
        bound; Max-Age/path/Secure/HttpOnly supported. Clear session/restart/project switch removes
        them.
      </p>
      <label>
        <input
          aria-label="Use session cookies"
          type="checkbox"
          checked={!!request.useSessionCookies}
          disabled={busy || request.protocol !== 'http'}
          onChange={(e) => onChange(e.target.checked)}
        />
        Send matching imported cookies for this HTTP request (saved opt-in)
      </label>
      <button disabled={busy} onClick={() => work('session_cookie_summary')}>
        Inspect session cookie count
      </button>
      <button
        disabled={busy || request.protocol !== 'http' || run?.state !== 'complete'}
        onClick={() => work('import_response_cookies')}
      >
        Import reviewed response cookies
      </button>
      <button disabled={busy} onClick={() => work('clear_session_cookies')}>
        Clear session cookies
      </button>
      <p role="status">{message}</p>
    </section>
  );
}
