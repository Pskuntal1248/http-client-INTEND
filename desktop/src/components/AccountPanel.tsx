import { TeamPanel } from './TeamPanel';
import type { Workspace } from '../types';
import { useEffect, useRef, useState } from 'react';
import { command, native } from '../lib/bridge';
export type IdentityProvider = 'google' | 'github';

type Configuration = {
  configured: boolean;
  serviceOrigin: string;
  signedIn: boolean;
  notice: string;
  configurationError?: string;
  pendingAuthorizationUrl?: string;
};
type Identity = {
  displayName: string;
  provider: string;
  expiresAt: number;
  repoConnected: boolean;
  userId: string;
};
export function AccountPanel({
  onSource,
  workspace,
  onSignedIn,
  identityOnly = false,
  preferredProvider,
}: {
  onSource: (source: unknown) => void;
  workspace: Workspace;
  onSignedIn?: () => void;
  identityOnly?: boolean;
  preferredProvider?: IdentityProvider;
}) {
  const mounted = useRef(false);
  const signedInCallback = useRef(onSignedIn);
  signedInCallback.current = onSignedIn;
  const [provider, setProvider] = useState('');
  const [view, setView] = useState<'identity' | 'repositories' | 'teams'>('identity');
  const currentView = identityOnly ? 'identity' : view;
  const [config, setConfig] = useState<Configuration>(),
    [identity, setIdentity] = useState<Identity>(),
    [url, setUrl] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [owner, setOwner] = useState(''),
    [repository, setRepository] = useState(''),
    [review, setReview] = useState<{ ticket: string; digest: string; review: unknown }>();
  useEffect(() => {
    mounted.current = true;
    let active = true;
    command<Configuration | undefined>('account_configuration')
      .then(async (c) => {
        if (!active) return;
        setConfig(c);
        if (!c) setMessage('Account configuration is unavailable. Local work stays available.');
        if (c?.pendingAuthorizationUrl) setUrl(c.pendingAuthorizationUrl);
        if (c?.signedIn) {
          const status = await command<Identity>('account_status');
          if (!active || !status) return;
          setIdentity(status);
          signedInCallback.current?.();
        }
      })
      .catch((e) => {
        if (active) setMessage(String(e));
      });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, []);
  let destination = '';
  let signInLink = '';
  try {
    const parsed = new URL(url);
    destination = parsed.origin;
    if (
      !parsed.username &&
      !parsed.password &&
      (parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' &&
          ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)))
    ) {
      signInLink = parsed.href;
    }
  } catch {}
  const repositorySummary = review?.review as
    | { repository?: string; branch?: string; commit?: string; files?: unknown[]; bytes?: number }
    | undefined;
  const [inspected, setInspected] = useState(false);
  useEffect(() => setInspected(false), [review]);
  async function action(f: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await f();
    } catch (e) {
      if (mounted.current) setMessage(String(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <section className="account-panel" aria-label="Optional account">
      <header className="account-page-heading">
        <div>
          <span className="eyebrow">ACCOUNT AND SHARING</span>
          <h3>Your account</h3>
          <p>
            Keep local work independent. Connect identity, source access and private teams
            separately.
          </p>
        </div>
        <span className={'account-state ' + (identity ? 'connected' : '')}>
          {identity ? 'Signed in' : 'Local only'}
        </span>
      </header>
      {!identityOnly && (
        <nav className="account-view-tabs" aria-label="Account views">
          {(
            [
              ['identity', 'Identity'],
              ['repositories', 'Repositories'],
              ['teams', 'Teams'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} aria-pressed={currentView === id} onClick={() => setView(id)}>
              {label}
            </button>
          ))}
        </nav>
      )}
      <div className="account-local-note">
        <strong>Local work stays yours</strong>
        <p>
          Sign-in is optional. Local requests, source tools and BYOK AI stay available. No workspace
          uploads or source sharing happen automatically.
        </p>
      </div>
      <div hidden={currentView !== 'identity'} className="account-identity">
        {config?.configurationError && <p>{config.configurationError}</p>}
        {config && (
          <p>
            Account service:{' '}
            {config.configured
              ? config.serviceOrigin
              : 'Not configured. Local work stays available.'}
          </p>
        )}
        {config?.configured && (
          <>
            {!identity && !url && (
              <div className="modal-actions">
                {(['google', 'github'] as const)
                  .filter((candidate) => !preferredProvider || candidate === preferredProvider)
                  .map((candidate) => {
                    const label = candidate === 'google' ? 'Google' : 'GitHub';
                    return (
                      <button
                        key={candidate}
                        disabled={busy}
                        onClick={() =>
                          action(async () => {
                            const r = await command<{ authorizationUrl: string }>('account_begin', {
                              provider: candidate,
                            });
                            if (!mounted.current) return;
                            setProvider(label);
                            setUrl(r.authorizationUrl);
                          })
                        }
                      >
                        Prepare {label} sign-in
                      </button>
                    );
                  })}
              </div>
            )}
            {url && (
              <div>
                <h4>Review sign-in destination</h4>
                <p>
                  This URL starts provider consent for identity only. Review the service and
                  provider before opening it yourself. No browser opens automatically.
                </p>
                <div className="account-review-summary">
                  <div>
                    <span>Destination</span>
                    <strong>{destination || 'Not available'}</strong>
                  </div>
                  <div>
                    <span>Provider</span>
                    <strong>{provider || 'Review URL below'}</strong>
                  </div>
                  <div>
                    <span>Purpose</span>
                    <strong>Identity only</strong>
                  </div>
                  <div>
                    <span>Data sharing</span>
                    <strong>No workspace upload</strong>
                  </div>
                </div>
                <details className="account-exact">
                  <summary>Inspect exact authorization URL</summary>
                  <textarea
                    className="modal-json"
                    style={{ width: '100%', minHeight: 150 }}
                    aria-label="Sign-in authorization URL"
                    readOnly
                    value={url}
                  />
                </details>
                <p>
                  Open the reviewed link in your browser. Return here after consent and check your
                  sign-in.
                </p>
                {signInLink && (
                  <div className="modal-actions">
                    {native() ? (
                      <button
                        disabled={busy}
                        onClick={() =>
                          action(async () => {
                            await navigator.clipboard.writeText(signInLink);
                            if (mounted.current)
                              setMessage('Link copied. Paste it into your browser.');
                          })
                        }
                      >
                        Copy sign-in link
                      </button>
                    ) : (
                      <a href={signInLink} target="_blank" rel="noopener noreferrer">
                        Open sign-in in browser
                      </a>
                    )}
                  </div>
                )}
                <button
                  disabled={busy}
                  onClick={() =>
                    action(async () => {
                      const r = await command<Identity & { ready: boolean }>('account_finish');
                      if (!mounted.current) return;
                      if (r.ready) {
                        const status = await command<Identity>('account_status');
                        if (!mounted.current) return;
                        if (!status)
                          throw new Error('Account session could not be loaded. Try again.');
                        setIdentity(status);
                        setUrl('');
                        setMessage(
                          'Signed in. Identity consent did not upload a workspace or grant repository access.',
                        );
                        signedInCallback.current?.();
                      } else setMessage('Consent is not complete. Nothing else was sent.');
                    })
                  }
                >
                  Check completed sign-in
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    action(async () => {
                      setUrl('');
                      await command('account_cancel');
                      setMessage('Sign-in cancelled. No account session created.');
                    })
                  }
                >
                  Cancel sign-in
                </button>
              </div>
            )}
            {identity && (
              <div>
                <h4>Connected identity</h4>
                <p>
                  Account ID: <code>{identity.userId}</code>
                </p>
                <p>
                  Signed in: {identity.displayName} ({identity.provider}). Session expires{' '}
                  {new Date(identity.expiresAt * 1000).toLocaleString()}.
                </p>
                <p>
                  Source access and team snapshots use separate review actions in their own views.
                  Sign-in alone never uploads data.
                </p>
              </div>
            )}
          </>
        )}
      </div>
      {!identityOnly && (
        <>
          <div hidden={currentView !== 'repositories'} className="account-repositories">
            <h4>Repository access</h4>
            <p>
              Source access is separate from sign-in. No automatic clone, workspace upload or AI
              sharing.
            </p>
            {!identity && (
              <div className="account-empty">
                <h4>Sign in to review source access</h4>
                <p>
                  Use Identity to connect an account first. Local source folders remain available
                  without an account.
                </p>
                <button onClick={() => setView('identity')}>Open identity</button>
              </div>
            )}
            {identity && identity.provider !== 'github' && (
              <p>
                Read-only repository connection requires a GitHub identity. Your current identity
                remains connected; sign out explicitly before choosing another provider.
              </p>
            )}
            {identity?.provider === 'github' && (
              <div>
                <h4>Separate read-only repository connection</h4>
                <p>
                  Personal-account GitHub App installation required. Sign-in is not repository
                  consent. Preview reads repository metadata and selected Java/Python file names,
                  not file contents. No full clone, write, execution or AI disclosure.
                  Organization/delegated repositories unsupported.
                </p>
                <div className="account-repo-fields">
                  <label>
                    Repository owner
                    <input
                      aria-label="Connected repository owner"
                      value={owner}
                      onChange={(e) => {
                        setOwner(e.target.value);
                        setReview(undefined);
                      }}
                    />
                  </label>
                  <label>
                    Repository name
                    <input
                      aria-label="Connected repository name"
                      value={repository}
                      onChange={(e) => {
                        setRepository(e.target.value);
                        setReview(undefined);
                      }}
                    />
                  </label>
                </div>
                <button
                  disabled={busy || !owner || !repository}
                  onClick={() =>
                    action(async () => {
                      setReview(await command('account_repo_prepare', { owner, repository }));
                    })
                  }
                >
                  Review read-only source connection
                </button>
                {review && (
                  <>
                    <div className="account-review-summary">
                      <div>
                        <span>Repository</span>
                        <strong>{repositorySummary?.repository || owner + '/' + repository}</strong>
                      </div>
                      <div>
                        <span>Ref</span>
                        <strong>{repositorySummary?.branch || 'Not available'}</strong>
                      </div>
                      <div>
                        <span>Selected source</span>
                        <strong>
                          {repositorySummary?.files?.length ?? 0}{' '}
                          {(repositorySummary?.files?.length ?? 0) === 1 ? 'file' : 'files'} ·{' '}
                          {repositorySummary?.bytes ?? 0} bytes
                        </strong>
                      </div>
                      <div>
                        <span>Commit</span>
                        <code>{repositorySummary?.commit || 'Not available'}</code>
                      </div>
                    </div>
                    <details
                      className="account-exact"
                      onToggle={(e) => {
                        if (e.currentTarget.open) setInspected(true);
                      }}
                    >
                      <summary>Inspect exact repository review</summary>
                      <textarea
                        className="modal-json account-repo-review"
                        aria-label="Exact connected repository review"
                        readOnly
                        value={JSON.stringify(review.review, null, 2)}
                      />
                    </details>
                    <button
                      disabled={busy || !inspected}
                      onClick={() =>
                        action(async () => {
                          const exact = review;
                          setReview(undefined);
                          const source = await command('account_repo_fetch', {
                            ticket: exact.ticket,
                            digest: exact.digest,
                          });
                          onSource(source);
                          setMessage(
                            'Selected source copied read-only. No execution or AI disclosure.',
                          );
                        })
                      }
                    >
                      Download reviewed source copy
                    </button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        action(async () => {
                          const exact = review;
                          setReview(undefined);
                          await command('account_repo_cancel', { ticket: exact.ticket });
                        })
                      }
                    >
                      Cancel repository connection
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          <div hidden={currentView !== 'teams'} className="account-teams">
            <h4 hidden={!!identity}>Private teams</h4>
            {identity ? (
              <TeamPanel
                workspace={workspace}
                serviceOrigin={config?.serviceOrigin || 'Configured account service'}
              />
            ) : (
              <div className="account-empty">
                <h4>Sign in to open private teams</h4>
                <p>
                  Team membership and reviewed snapshots use the configured account service. Nothing
                  uploads when you sign in.
                </p>
                <button onClick={() => setView('identity')}>Open identity</button>
              </div>
            )}
          </div>
        </>
      )}
      <div hidden={currentView !== 'identity' || !identity} className="account-session-actions">
        {' '}
        <button
          disabled={busy || !identity}
          onClick={() =>
            action(async () => {
              setIdentity(await command<Identity>('account_status'));
              setMessage('Account session checked. No local workspace data was uploaded.');
            })
          }
        >
          Check account session
        </button>
        <button
          disabled={busy || !identity}
          onClick={() =>
            action(async () => {
              try {
                await command('account_logout');
                setMessage('Signed out and service session revoked. Local data unchanged.');
              } finally {
                setIdentity(undefined);
                setUrl('');
                setReview(undefined);
              }
            })
          }
        >
          Sign out
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      <details className="account-technical">
        <summary>Session storage and service limits</summary>
        <p>
          Account session stays in the Java process memory, not local workspace files or browser
          storage. Restart signs out. This development service is loopback-only;
          deployed/native/provider acceptance remains open.
        </p>
      </details>
    </section>
  );
}
