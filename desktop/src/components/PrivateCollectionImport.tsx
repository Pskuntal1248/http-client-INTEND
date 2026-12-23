import { useEffect, useRef, useState } from 'react';
import { command } from '../lib/bridge';
import type { Workspace } from '../types';
export function PrivateCollectionImport({ onReview }: { onReview: (w: Workspace) => void }) {
  const [url, setUrl] = useState(''),
    [kind, setKind] = useState('bearer'),
    [username, setUsername] = useState(''),
    [header, setHeader] = useState('X-API-Key'),
    [secret, setSecret] = useState(''),
    [review, setReview] = useState<{
      ticket: string;
      source: unknown;
      credentialUsed: boolean;
      notice: string;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setReview(null);
  }, [url, kind, username, header, secret]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const source = () => ({
    url,
    kind,
    username: kind === 'basic' ? username : '',
    header: kind === 'apiKey' ? header : '',
  });
  async function prepare() {
    const g = generation.current;
    setBusy(true);
    try {
      await command('private_import_credential', { value: kind === 'none' ? '' : secret });
      const r = await command<{
        ticket: string;
        source: unknown;
        credentialUsed: boolean;
        notice: string;
      }>('private_import_prepare', { source: source() });
      if (g === generation.current) setReview(r);
    } catch (e) {
      if (g === generation.current) setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function fetchSource() {
    if (!review) return;
    const g = generation.current;
    setBusy(true);
    setReview(null);
    try {
      const r = await command<{ text: string }>('private_import_fetch', {
        ticket: review.ticket,
        source: review.source,
      });
      if (g !== generation.current) return;
      const { batchSources } = await import('../lib/import-batch');
      if (g !== generation.current) return;
      const w = batchSources([{ name: 'private-remote.json', text: r.text }]).workspace;
      setMessage(
        'Downloaded once. Review imported contents separately; nothing applied or executed.',
      );
      onReview(w);
    } catch (e) {
      if (g === generation.current) setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="private-collection-import">
      <summary>Private collection URL import</summary>
      <p>
        Session-only none/Bearer/Basic/API-key header. One reviewed GET,no cookies,redirects or auth
        retry. Import review remains separate. Not private Git or browser sign-in. Source and
        response can contain private values.
      </p>
      <label>
        Private collection URL
        <input
          aria-label="Private collection URL"
          disabled={busy}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com/collection.json"
        />
      </label>
      <label>
        Import authentication
        <select
          aria-label="Import authentication"
          disabled={busy}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="none">No authentication</option>
          <option value="bearer">Bearer token</option>
          <option value="basic">Basic authentication</option>
          <option value="apiKey">API-key header</option>
        </select>
      </label>
      {kind === 'basic' && (
        <label>
          Import username
          <input
            aria-label="Import username"
            disabled={busy}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
      )}
      {kind === 'apiKey' && (
        <label>
          Import API-key header
          <input
            aria-label="Import API-key header"
            disabled={busy}
            value={header}
            onChange={(e) => setHeader(e.target.value)}
          />
        </label>
      )}
      {kind !== 'none' && (
        <label>
          Session import credential
          <input
            aria-label="Session import credential"
            type="password"
            autoComplete="off"
            disabled={busy}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
          />
        </label>
      )}
      <button disabled={busy || !url || (kind !== 'none' && !secret)} onClick={prepare}>
        Review private collection download
      </button>
      <button
        disabled={busy}
        onClick={async () => {
          generation.current++;
          setReview(null);
          setSecret('');
          await command('private_import_credential', { value: '' });
          await command('private_import_decline');
          setMessage(
            'Import credential cleared from this editor and backend session. No download.',
          );
        }}
      >
        Clear import credential
      </button>
      <p role="status">{message}</p>
      {review && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-label="Review private collection download"
        >
          <div className="modal">
            <h2>Review private collection download</h2>
            <p>
              Maximum requests: 1 GET. Credential used:{' '}
              {review.credentialUsed ? 'yes, session secret hidden' : 'no'}. No imported request
              sent. Credentials may grant access to this exact source.
            </p>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(review.source, null, 2)}
            </pre>
            <p>{review.notice}</p>
            <button disabled={busy} onClick={fetchSource}>
              Download reviewed collection once
            </button>
            <button
              disabled={busy}
              onClick={async () => {
                setReview(null);
                await command('private_import_decline');
              }}
            >
              Cancel private download review
            </button>
          </div>
        </div>
      )}
    </details>
  );
}
