import { useState, useEffect } from 'react';
import { command } from '../lib/bridge';
import { Workspace, portable } from '../types';
type Team = { teamId: string; name: string; role: string; revision: number; hasSnapshot: boolean };
type Review = {
  teamId: string;
  expectedRevision: number;
  snapshot: unknown;
  kind: 'publish' | 'download';
};
export function TeamPanel({
  workspace,
  serviceOrigin,
}: {
  workspace: Workspace;
  serviceOrigin: string;
}) {
  const [teams, setTeams] = useState<Team[]>([]),
    [selected, setSelected] = useState<Team>(),
    [name, setName] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [review, setReview] = useState<Review>(),
    [approved, setApproved] = useState(false),
    [target, setTarget] = useState(''),
    [role, setRole] = useState('viewer'),
    [memberRole, setMemberRole] = useState('viewer'),
    [cancelId, setCancelId] = useState(''),
    [invite, setInvite] = useState(''),
    [inviteTeam, setInviteTeam] = useState(''),
    [details, setDetails] = useState('');
  let detailSummary: {
    members?: Record<string, string>;
    audit?: { action?: string; at?: number; actor?: string }[];
  } | null = null;
  try {
    detailSummary = details ? JSON.parse(details) : null;
  } catch {}
  const [inspected, setInspected] = useState(false);
  useEffect(() => {
    setInspected(false);
    setApproved(false);
  }, [review]);
  function selectTeam(team: Team) {
    setSelected(team);
    setTeams((items) => items.map((t) => (t.teamId === team.teamId ? team : t)));
  }
  async function request<T>(action: string, args: Record<string, unknown> = {}): Promise<T> {
    return command<T>('account_team', { action, ...args });
  }
  async function action(f: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await f();
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    setReview(undefined);
    setApproved(false);
    setDetails('');
  }
  function download(snapshot: unknown) {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'intend-reviewed-team-snapshot.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="team-panel" aria-label="Private team snapshots">
      <header className="team-page-heading">
        <div>
          <span className="eyebrow">PRIVATE WORKSPACES</span>
          <h4>Team snapshots</h4>
        </div>
        <span className="account-state">Review before sharing</span>
      </header>
      <p>
        Explicit reviewed backups, not background sync. Downloading a snapshot never replaces your
        active workspace. Portable redaction can miss private names, URLs, notes or bodies. Review
        every field before upload.
      </p>
      <button
        disabled={busy}
        onClick={() =>
          action(async () => {
            setTeams((await request<{ teams: Team[] }>('list')).teams);
            reset();
          })
        }
      >
        List my private teams
      </button>
      <details className="team-create">
        <summary>Create a private team</summary>
        <div className="account-repo-fields">
          <label>
            New private team name
            <input
              aria-label="New private team name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button
            disabled={busy || !name.trim()}
            onClick={() =>
              action(async () => {
                const team = await request<Team>('create', { name });
                setSelected(team);
                setTeams((await request<{ teams: Team[] }>('list')).teams);
                reset();
                setMessage(
                  'Private team created on configured service. No workspace uploaded or person invited.',
                );
              })
            }
          >
            Create private team
          </button>
        </div>
      </details>
      <div className="team-list" aria-label="My private teams">
        {teams.map((t) => (
          <button
            key={t.teamId}
            aria-pressed={selected?.teamId === t.teamId}
            disabled={busy}
            onClick={() =>
              action(async () => {
                selectTeam(await request<Team>('read', { teamId: t.teamId }));
                reset();
              })
            }
          >
            <strong>{t.name}</strong>
            <small>
              {t.role} · revision {t.revision}
            </small>
          </button>
        ))}
      </div>
      {!teams.length && (
        <p className="muted">
          No teams loaded. List your teams, create one or accept an invitation below.
        </p>
      )}
      {selected && (
        <div className="team-selected">
          <header>
            <div>
              <h4>{selected.name}</h4>
              <p>
                {selected.role} · revision {selected.revision}
              </p>
            </div>
            <span className="account-state">
              {selected.hasSnapshot ? 'Snapshot available' : 'No snapshot yet'}
            </span>
          </header>
          <div className="team-snapshot-actions">
            <button
              disabled={busy || !['owner', 'editor'].includes(selected.role)}
              onClick={() => {
                setReview({
                  kind: 'publish',
                  teamId: selected.teamId,
                  expectedRevision: selected.revision,
                  snapshot: portable(workspace),
                });
                setApproved(false);
              }}
            >
              Review current portable workspace for upload
            </button>
            <button
              disabled={busy}
              onClick={() =>
                action(async () => {
                  const r = await request<Team & { snapshot?: unknown }>('read', {
                    teamId: selected.teamId,
                  });
                  selectTeam(r);
                  if (!r.snapshot) throw Error('No published snapshot');
                  setReview({
                    kind: 'download',
                    teamId: r.teamId,
                    expectedRevision: r.revision,
                    snapshot: r.snapshot,
                  });
                  setApproved(false);
                })
              }
            >
              Review latest private snapshot
            </button>
            <button
              disabled={busy}
              onClick={() =>
                action(async () => {
                  setDetails(
                    JSON.stringify(await request('audit', { teamId: selected.teamId }), null, 2),
                  );
                })
              }
            >
              Read team audit
            </button>
          </div>
          {selected.role === 'owner' && (
            <details className="team-members">
              <summary>Manage invitations and members</summary>
              <h4>Invite an account</h4>
              <p>
                Recipient must sign in and provide their exact account ID. No email/messages sent.
                Editor can publish,viewer can only read. Invite does not add membership until that
                account accepts.
              </p>
              <input
                aria-label="Invite account ID"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
              <select
                aria-label="Invite role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
              </select>
              <button
                disabled={busy || !target}
                onClick={() =>
                  action(async () => {
                    setDetails(
                      JSON.stringify(
                        await request('invite', { teamId: selected.teamId, userId: target, role }),
                        null,
                        2,
                      ),
                    );
                  })
                }
              >
                Create reviewed account-ID invitation
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  action(async () => {
                    setDetails(
                      JSON.stringify(
                        await request('members', { teamId: selected.teamId }),
                        null,
                        2,
                      ),
                    );
                  })
                }
              >
                Read members and pending invitations
              </button>
              <h4>Manage exact member account</h4>
              <p>
                Uses account ID above. Changes affect this team only;last owner cannot be removed or
                demoted.
              </p>
              <select
                aria-label="New member role"
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value)}
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
                <option value="owner">Owner</option>
              </select>
              <button
                disabled={busy || !target}
                onClick={() =>
                  action(async () => {
                    selectTeam(
                      await request<Team>('changeRole', {
                        teamId: selected.teamId,
                        userId: target,
                        role: memberRole,
                      }),
                    );
                    setMessage('Member role changed.');
                    reset();
                  })
                }
              >
                Change exact member role
              </button>
              <button
                disabled={busy || !target}
                onClick={() =>
                  action(async () => {
                    selectTeam(
                      await request<Team>('remove', { teamId: selected.teamId, userId: target }),
                    );
                    setMessage('Member access removed.');
                    reset();
                  })
                }
              >
                Remove exact member access
              </button>
              <input
                aria-label="Cancel invitation ID"
                value={cancelId}
                onChange={(e) => setCancelId(e.target.value)}
              />
              <button
                disabled={busy || !cancelId}
                onClick={() =>
                  action(async () => {
                    await request('cancelInvite', { teamId: selected.teamId, inviteId: cancelId });
                    setMessage('Invitation cancelled.');
                    reset();
                  })
                }
              >
                Cancel exact invitation
              </button>
            </details>
          )}
        </div>
      )}
      <details className="team-accept">
        <summary>Accept an invitation addressed to my account</summary>
        <input
          aria-label="Invitation team ID"
          placeholder="Team ID"
          value={inviteTeam}
          onChange={(e) => setInviteTeam(e.target.value)}
        />
        <input
          aria-label="Invitation ID"
          placeholder="Invitation ID"
          value={invite}
          onChange={(e) => setInvite(e.target.value)}
        />
        <button
          disabled={busy || !invite || !inviteTeam}
          onClick={() =>
            action(async () => {
              selectTeam(await request<Team>('accept', { teamId: inviteTeam, inviteId: invite }));
              setTeams((await request<{ teams: Team[] }>('list')).teams);
              reset();
            })
          }
        >
          Accept this invitation
        </button>
      </details>
      {review && (
        <div className="team-exact-review">
          <h4>
            {review.kind === 'publish'
              ? 'Review exact outgoing snapshot'
              : 'Review exact incoming snapshot'}
          </h4>
          <p></p>
          <div className="account-review-summary">
            <div>
              <span>Team</span>
              <strong>{selected?.name || review.teamId}</strong>
            </div>
            <div>
              <span>Revision</span>
              <strong>{review.expectedRevision}</strong>
            </div>
            <div>
              <span>Action</span>
              <strong>
                {review.kind === 'publish' ? 'Upload to configured service' : 'Download local JSON'}
              </strong>
            </div>
            <div>
              <span>Destination</span>
              <strong>{review.kind === 'publish' ? serviceOrigin : 'Local JSON file'}</strong>
            </div>
            <div>
              <span>Requests</span>
              <strong>{(review.snapshot as Workspace)?.requests?.length ?? 0}</strong>
            </div>
          </div>
          <p>
            Team ID: {review.teamId}.{' '}
            {review.kind === 'publish'
              ? 'Upload only to configured account service after approval. Changed remote revision refuses overwrite.'
              : 'Local JSON download only. Nothing imports or replaces local workspace automatically.'}
          </p>
          <details
            className="account-exact"
            onToggle={(e) => {
              if (e.currentTarget.open) setInspected(true);
            }}
          >
            <summary>Inspect exact private snapshot</summary>
            <textarea
              className="modal-json account-repo-review"
              aria-label="Exact private team snapshot"
              value={JSON.stringify(review.snapshot, null, 2)}
              readOnly
            />
          </details>
          <label>
            <input
              aria-label="Approve exact private team snapshot"
              type="checkbox"
              disabled={!inspected || busy}
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />
            I reviewed this exact snapshot, team, destination and private values.
          </label>
          <div>
            <button
              disabled={busy || !approved || !inspected}
              onClick={() =>
                action(async () => {
                  const exact = review;
                  setReview(undefined);
                  setApproved(false);
                  if (exact.kind === 'publish') {
                    selectTeam(
                      await request<Team>('publish', {
                        teamId: exact.teamId,
                        expectedRevision: exact.expectedRevision,
                        snapshot: exact.snapshot,
                      }),
                    );
                    setMessage('Exact reviewed snapshot published. Local workspace unchanged.');
                  } else {
                    download(exact.snapshot);
                    setMessage('Reviewed snapshot downloaded. Import remains a separate review.');
                  }
                })
              }
            >
              {review.kind === 'publish'
                ? 'Publish exact reviewed snapshot'
                : 'Download exact reviewed snapshot'}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                setReview(undefined);
                setApproved(false);
              }}
            >
              Cancel snapshot review
            </button>
          </div>
        </div>
      )}
      {detailSummary?.members && (
        <section className="team-member-list" aria-label="Current team members">
          <h4>Current members</h4>
          <p>
            Exact account IDs and service-enforced roles. Select an account ID in the management
            controls to change access.
          </p>
          {Object.entries(detailSummary.members).map(([id, role]) => (
            <div key={id}>
              <code>{id}</code>
              <span className="account-state">{role}</span>
            </div>
          ))}
        </section>
      )}
      {details && (
        <details className="team-service-details" open>
          <summary>Exact service details</summary>
          <textarea
            className="modal-json account-repo-review"
            aria-label="Private team details"
            readOnly
            value={details}
          />
        </details>
      )}{' '}
      {message && <p role="status">{message}</p>}
      <p>
        Sign-out revokes future account reads but does not delete local data or downloaded
        snapshots. Team access/roles are enforced by service,not this UI.
      </p>
    </section>
  );
}
