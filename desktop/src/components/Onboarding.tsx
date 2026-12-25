import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownToLine, ArrowRight, Code2, Github, Play } from 'lucide-react';
import { importFormats } from './WorkspaceMarks';
import { IdentityMark } from './OAuthPreset';
import { command } from '../lib/bridge';
import { QUICKSTART_URL } from '../lib/onboarding';
import type { Run, Workspace } from '../types';
import { AccountPanel, type IdentityProvider } from './AccountPanel';
import '../styles/onboarding.css';

export type OnboardingAction = 'example' | 'request' | 'import' | 'sample' | 'workspace';

type AccountConfiguration = {
  configured: boolean;
  configurationError?: string;
};

const tasks = [
  {
    action: 'example',
    icon: Play,
    title: 'Send a sample request',
    detail: 'Select Send in the editor to fetch a public JSON example.',
  },
  {
    action: 'request',
    icon: Code2,
    title: 'Start from scratch',
    detail: 'Choose a protocol and enter your endpoint.',
  },
  {
    action: 'import',
    icon: ArrowDownToLine,
    title: 'Import a collection',
    detail:
      'Bring a Postman or Insomnia collection, an OpenAPI spec, or a cURL command.',
  },
] as const;

export function Onboarding({
  workspace,
  onChoose,
  onDismiss,
}: {
  workspace: Workspace;
  onChoose: (action: OnboardingAction) => void | Promise<void>;
  onDismiss: () => void;
}) {
  const [screen, setScreen] = useState<'welcome' | 'account'>('welcome');
  const [account, setAccount] = useState<'checking' | 'available' | 'unavailable'>('checking');
  const [provider, setProvider] = useState<IdentityProvider>('google');
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState<OnboardingAction | null>(null);
  const [error, setError] = useState('');
  const [failedAction, setFailedAction] = useState<OnboardingAction | null>(null);
  const busyRef = useRef(false);
  const mounted = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const titleId = useId();
  const descriptionId = useId();
  const markConnected = useCallback(() => setConnected(true), []);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    // Configuration is read-only; provider consent is only started inside AccountPanel.
    command<AccountConfiguration | undefined>('account_configuration')
      .then((config) => {
        if (active)
          setAccount(
            config?.configured && !config.configurationError ? 'available' : 'unavailable',
          );
      })
      .catch(() => {
        if (active) setAccount('unavailable');
      });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const previous = document.activeElement;
    const root = dialog.current;
    if (!root) return;
    const focusable = () =>
      Array.from(
        root.querySelectorAll<HTMLElement>(
          'button, a[href], input, textarea, select, summary, [tabindex]',
        ),
      ).filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.matches(':disabled') &&
          !element.closest('[hidden], [inert]') &&
          element.getClientRects().length > 0,
      );
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!busyRef.current) dismiss.current();
      } else if (event.key === 'Tab') {
        const targets = focusable();
        const first = targets[0];
        const last = targets[targets.length - 1];
        const current = document.activeElement;
        if (!first) {
          event.preventDefault();
          root?.focus();
        } else if (
          event.shiftKey &&
          (current === first || !targets.includes(current as HTMLElement))
        ) {
          event.preventDefault();
          last.focus();
        } else if (
          !event.shiftKey &&
          (current === last || !targets.includes(current as HTMLElement))
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    function containFocus(event: FocusEvent) {
      if (event.target instanceof Node && !root?.contains(event.target)) {
        (focusable()[0] || root)?.focus();
      }
    }
    document.addEventListener('keydown', handleKey, true);
    document.addEventListener('focusin', containFocus);
    heading.current?.focus();
    return () => {
      document.removeEventListener('keydown', handleKey, true);
      document.removeEventListener('focusin', containFocus);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  useEffect(() => {
    heading.current?.focus();
  }, [screen, connected]);

  async function choose(action: OnboardingAction) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(action);
    setError('');
    setFailedAction(null);
    try {
      await onChoose(action);
    } catch (reason) {
      if (mounted.current) {
        setError(reason instanceof Error ? reason.message : String(reason));
        setFailedAction(action);
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  function navigate(next: typeof screen) {
    if (busyRef.current) return;
    setError('');
    setFailedAction(null);
    setScreen(next);
  }

  return createPortal(
    <div className="onboarding-overlay">
      <div
        ref={dialog}
        className={`onboarding-dialog${screen === 'welcome' ? ' onboarding-welcome' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={busy !== null}
        tabIndex={-1}
      >
        <header className="onboarding-header">
          <span className="onboarding-brand">INTEND</span>
          <button
            type="button"
            className="onboarding-close"
            disabled={busy !== null}
            onClick={() => {
              if (!busyRef.current) onDismiss();
            }}
          >
            Skip for now
          </button>
        </header>

        <div className="onboarding-content">
          <h1 ref={heading} id={titleId} tabIndex={-1} className="onboarding-title">
            {screen === 'welcome'
              ? 'Welcome to INTEND'
              : `Continue with ${provider === 'google' ? 'Google' : 'GitHub'}`}
          </h1>
          <p id={descriptionId} className="onboarding-description">
            {screen === 'welcome'
              ? 'Your requests stay on this device. No account required.'
              : 'Review the sign-in link, complete sign-in in your browser, then return to INTEND.'}
          </p>

          {screen === 'welcome' && (
            <>
              <div className="onboarding-tasks">
                {tasks.map(({ action, icon: Icon, title, detail }) => (
                  <button
                    type="button"
                    className={`onboarding-task${action === 'example' ? ' onboarding-featured' : ''}`}
                    key={action}
                    disabled={busy !== null}
                    onClick={() => void choose(action)}
                  >
                    <Icon aria-hidden="true" size={18} />
                    <span className="task-copy">
                      <span className="onboarding-task-title">{title}</span>
                      <span className="onboarding-task-detail">{detail}</span>
                      {action === 'example' && <code className="onboarding-endpoint"><b>GET</b> {QUICKSTART_URL}</code>}
                      {action === 'import' && (
                        <span className="task-formats" aria-hidden="true">
                          {(['postman', 'insomnia', 'openapi', 'curl'] as const).map(key => (
                            <i key={key} style={{ maskImage: 'url("' + importFormats[key].mark + '")' }} />
                          ))}
                        </span>
                      )}
                    </span>
                    <ArrowRight aria-hidden="true" size={16} />
                  </button>
                ))}
              </div>
              <div className="onboarding-welcome-actions">
                <button type="button" disabled={busy !== null} onClick={() => void choose('sample')}>
                  Explore a sample project
                </button>
                {account === 'available' && !connected && (
                  <>
                    <button type="button" onClick={() => {
                      setProvider('google');
                      navigate('account');
                    }}>
                      <IdentityMark id="google" />
                      Continue with Google
                    </button>
                    <button type="button" onClick={() => {
                      setProvider('github');
                      navigate('account');
                    }}>
                      <Github aria-hidden="true" size={17} />
                      Continue with GitHub
                    </button>
                  </>
                )}
              </div>
              <p hidden={account === 'unavailable' && !connected} className="onboarding-account-status" role="status">
                {connected
                  ? 'You’re signed in. Your workspace stays local.'
                  : account === 'checking'
                    ? 'Checking sign-in availability…'
                    : account === 'unavailable'
                      ? 'Working locally'
                      : 'You can sign in later from Account. Signing in keeps your workspace local.'}
              </p>
            </>
          )}

          {screen === 'account' && (
            <>
              {!connected && (
                <div className="onboarding-account">
                  <AccountPanel
                    identityOnly
                    preferredProvider={provider}
                    workspace={workspace}
                    onSource={() => {}}
                    onSignedIn={markConnected}
                  />
                </div>
              )}
              {connected && (
                <p hidden={account === 'unavailable' && !connected} className="onboarding-account-status" role="status">
                  Account connected. No workspace upload or repository authorization occurred
                  through sign-in.
                </p>
              )}
              <div className="onboarding-actions">
                <button type="button" onClick={() => navigate('welcome')}>
                  Back
                </button>
                <button
                  type="button"
                  className="onboarding-primary"
                  onClick={() => navigate('welcome')}
                >
                  Choose a starting point
                </button>
              </div>
            </>
          )}

          {busy && (
            <p className="onboarding-status" role="status">
              Opening your selection… Please wait.
            </p>
          )}
          {error && (
            <div className="onboarding-error" role="alert">
              <p>{error}</p>
              {failedAction && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void choose(failedAction)}
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
        <footer className="onboarding-footer">
          Reopen this guide any time from Getting started.
        </footer>
      </div>
    </div>,
    document.body,
  );
}

type TipsKind = 'request' | 'import' | 'sample';
type Tip = { title: string; text: string };
const tips: Record<TipsKind, Tip[]> = {
  request: [
    {
      title: 'Set the destination',
      text: 'Enter your endpoint in Request URL and choose the HTTP method. Use an API you control or have permission to call. A new request is an editable draft, not a sent request.',
    },
    {
      title: 'Review the configuration',
      text: 'Use the request editor tabs to configure parameters, headers, authentication and body as needed. Check the selected environment and variable values before sending; credentials belong only with their intended destination.',
    },
    {
      title: 'Send when you are ready',
      text: 'Choose Send beside the URL only after reviewing the destination and configuration. This performs a real network request. These tips never click Send or call an API for you.',
    },
    {
      title: 'Inspect, then save',
      text: 'Inspect the Response area: Body, Headers, Tests and Timeline. Sending is not the same as saving a collection request. Use Save when you want to persist your draft in the local workspace.',
    },
  ],
  import: [
    {
      title: 'Choose what to import',
      text: 'In the import dialog, select your collection or supported definition. Importing configuration does not send the requests it describes.',
    },
    {
      title: 'Review before applying',
      text: 'Inspect the import preview, warnings and any field-review choices before applying. Check destinations, authentication and scripts rather than trusting imported configuration.',
    },
    {
      title: 'Check environments',
      text: 'After applying, inspect imported requests and environments. Select the intended environment and supply your own missing variables or secrets. Review the resolved destination before any Send action.',
    },
    {
      title: 'Keep the intended changes',
      text: 'Review the resulting collection in the workspace. Applying an import and sending a request are separate actions. Save later edits to request drafts explicitly with Save; do not assume sending saves them.',
    },
  ],
  sample: [
    {
      title: 'A separate local project',
      text: 'The sample opens in its own local sample project, separate from your existing workspace. Its request drafts are unsaved; nothing has been sent.',
    },
    {
      title: 'Bring your own server',
      text: 'No real API server is bundled or started. Run an API you control on localhost and configure the sample URLs, environment values and credentials to match your own endpoints.',
    },
    {
      title: 'Review before trying',
      text: 'Select a sample draft and inspect its method, URL, headers and body. Only choose Send when your local server is ready and the request is appropriate. These tips do not send anything.',
    },
    {
      title: 'Inspect and keep what helps',
      text: 'Inspect the Response area after a send. Save drafts you want to keep using Save; sending does not save those drafts. You can return to your original project through the workspace project controls.',
    },
  ],
};

export function GettingStartedTips({
  kind,
  onDismiss,
}: {
  kind: 'request' | 'import' | 'sample';
  onDismiss: () => void;
}) {
  const [position, setPosition] = useState({ kind, step: 0 });
  const step = position.kind === kind ? position.step : 0;
  const steps = tips[kind];
  const tip = steps[step];
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const move = (next: number) => {
    setPosition({ kind, step: next });
    // Keep keyboard focus in the card without moving focus in the request editor.
    heading.current?.focus({ preventScroll: true });
  };

  return (
    <section className="getting-started-card" aria-labelledby={titleId}>
      <header className="getting-started-header">
        <span className="getting-started-eyebrow">
          QUICK WALKTHROUGH · {step + 1} / {steps.length}
        </span>
        <button type="button" className="getting-started-skip" onClick={onDismiss}>
          Skip tips
        </button>
      </header>
      <div aria-live="polite" aria-atomic="true">
        <h2 ref={heading} id={titleId} tabIndex={-1} className="getting-started-title">
          {tip.title}
        </h2>
        <p className="getting-started-description">{tip.text}</p>
      </div>
      <footer className="getting-started-actions">
        <button type="button" disabled={step === 0} onClick={() => move(step - 1)}>
          Back
        </button>
        {step < steps.length - 1 ? (
          <button type="button" onClick={() => move(step + 1)}>
            Next
          </button>
        ) : (
          <button type="button" onClick={onDismiss}>
            Done
          </button>
        )}
      </footer>
    </section>
  );
}

export function FirstRequestGuide({
  result,
  running,
  saved,
  onDismiss,
}: {
  result?: Run;
  running: boolean;
  saved: boolean;
  onDismiss: () => void;
}) {
  const succeeded = result?.state === 'complete' && result.status >= 200 && result.status < 300;
  let instruction = 'Review the URL, then choose Send to fetch a sample post.';
  if (running) {
    instruction = 'Waiting for the API response…';
  } else if (succeeded) {
    instruction = saved
      ? `HTTP ${result.status}. Your request is saved locally.`
      : `HTTP ${result.status}. Inspect Body for the JSON and Headers for metadata, then choose Save changes.`;
  } else if (result) {
    instruction = result.status
      ? `The API returned HTTP ${result.status}. Inspect the response, then try sending again.`
      : 'Inspect the response for details, then choose Send to try again.';
  }
  return (
    <section className="first-request-guide" aria-label="First request guide">
      <p role="status">
        <strong>First request</strong> {instruction}
      </p>
      <button type="button" onClick={onDismiss}>
        {saved && succeeded && !running ? 'Done' : 'Dismiss guide'}
      </button>
    </section>
  );
}
