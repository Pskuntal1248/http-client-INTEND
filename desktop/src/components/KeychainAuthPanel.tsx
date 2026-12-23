import { useState } from 'react';
import { ApiRequest } from '../types';
import { command } from '../lib/bridge';
export function KeychainAuthPanel({
  request,
  disabled,
  prepare,
  onReady,
  onExpand,
}: {
  request: ApiRequest;
  disabled: boolean;
  prepare: () => Promise<void>;
  onReady: () => void;
  onExpand: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  if (
    !['basic', 'bearer', 'apiKey', 'jwt', 'digest', 'awsSigV4', 'plugin'].includes(
      request.auth.kind,
    )
  )
    return null;
  const act = async (action: 'save' | 'load' | 'delete') => {
    if (
      !window.confirm(
        `${action === 'save' ? 'Save this request authentication credential to' : action === 'load' ? 'Load this request authentication credential from' : 'Delete this request authentication credential from'} the OS keychain? Explicit action only, no network request or plaintext fallback. Destination and auth settings must match when loading. OS permissions and other applications under your account affect protection.`,
      )
    )
      return;
    setBusy(true);
    try {
      if (action === 'save') await prepare();
      const answer = await command<{ message: string }>('keychain_auth', {
        request,
        action,
        approved: true,
      });
      if (action === 'load') onReady();
      setNotice(answer.message);
    } catch (e) {
      setNotice(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <details
      className="info-box keychain-auth"
      onToggle={(e) => {
        if (e.currentTarget.open) onExpand();
      }}
    >
      <summary>OS keychain (explicit)</summary>
      <p>
        Only this request's manual auth secret, bound on load to its literal URL/protocol/auth
        settings and local project path. No templated destinations, OAuth token/refresh state,
        listing or automatic access. After load, sending enforces the destination/auth/proxy
        binding. Restore settings or explicitly clear and replace the secret to use it elsewhere.
        Load returns no secret to the interface. Delete leaves the current session unchanged. Save
        replaces any prior credential for this request. Portable limit2,400 encoded bytes.
      </p>
      <p>
        OS storage is not a guarantee against other apps on your account. Mac/Windows packaging,
        signing and native acceptance remain unverified. Linux requires an unlocked Secret
        Service/KWallet. No plaintext file fallback. OS prompts may need your attention.
      </p>
      <button disabled={busy || disabled} onClick={() => act('save')}>
        Save auth to OS keychain
      </button>
      <button disabled={busy || disabled} onClick={() => act('load')}>
        Load auth from OS keychain
      </button>
      <button disabled={busy || disabled} onClick={() => act('delete')}>
        Delete stored keychain auth
      </button>
      {notice && <p role="status">{notice}</p>}
    </details>
  );
}
