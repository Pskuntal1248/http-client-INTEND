import { useState, useEffect, useRef } from 'react';
import { command } from '../lib/bridge';
export function FolderVariables({ path }: { path: string }) {
  const [text, setText] = useState('[]'),
    [notice, setNotice] = useState(''),
    [effective, setEffective] = useState(''),
    [busy, setBusy] = useState(false),
    [target, setTarget] = useState(''),
    [move, setMove] = useState<{
      source: string;
      target: string;
      operation: string;
      affectedFolders: number;
      revision: string;
      snapshot: unknown;
    } | null>(null),
    [snapshot, setSnapshot] = useState(''),
    [review, setReview] = useState<{
      revision: string;
      existingFolders: number;
      incomingFolders: number;
      snapshot: unknown;
    } | null>(null),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const work = async (action: string) => {
    if (busy) return;
    setBusy(true);
    try {
      if (
        action === 'save_folder_variables' &&
        !window.confirm(
          'Save reviewed ordinary folder values for ' +
            path +
            '? Values are private plaintext in this project. Saved values automatically apply to future explicit network sends in this folder and its descendants, including runner/benchmark. Descendant folders override ancestors; enabled environment/data-row variables override folders. No request sent now. Not included in workspace export or AI context. Do not put secrets in values.',
        )
      )
        return;
      if (
        action === 'delete_folder_variables' &&
        !window.confirm(
          'Delete only saved values for ' +
            path +
            '? Ancestor values may then apply to future sends. Nothing sent now.',
        )
      )
        return;
      const result = await command<{ found?: boolean; values?: unknown }>(action, {
        path,
        values: action === 'save_folder_variables' ? JSON.parse(text) : undefined,
      });
      if (!alive.current) return;
      if (action === 'load_folder_variables') {
        setText(JSON.stringify(result.values, null, 2));
        setNotice(
          result.found
            ? 'Exact folder values loaded for review,not saved.'
            : 'No exact folder record. Ancestors may still apply.',
        );
      } else if (action === 'effective_folder_variables') {
        setEffective(JSON.stringify(result, null, 2));
        setNotice(
          'Saved inherited folder values only. Enabled environment/data rows override these.',
        );
      } else {
        setEffective('');
        setNotice('Saved folder record changed. No requests sent.');
      }
    } catch (error) {
      if (alive.current) setNotice(String(error));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return (
    <details className="info-box folder-variable-editor">
      <summary>Saved folder variables</summary>
      <p>
        Exact folder: {path}. Plaintext literal ordinary values only, up to200rows per
        folder/4KBeach. Parent to child inheritance; enabled environment/data-row values win.
        Secret-like key names/templates refused, but this is not secret detection. Nothing sent on
        load/save. Saved values apply to future explicit HTTP/GraphQL/WS/SSE,runner and benchmark
        sends. AI requests do not use folder values. Saving a collection rename/delete offers a
        reviewed move/delete of matching saved records; keeping them leaves values at the old path.
        Project switching isolates them. Directory mirror excludes records. Ordinary workspace
        export can optionally include them, and import applies a reviewed merge that never deletes
        absent records. Use the separate reviewed project snapshot below for full replacement
        transfer. Snapshot values may contain private data: key checks are not secret detection.
      </p>
      <label>
        Review exact folder values
        <textarea
          aria-label="Folder variable review"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <button disabled={busy} onClick={() => work('load_folder_variables')}>
        Load exact folder values
      </button>
      <button disabled={busy} onClick={() => work('save_folder_variables')}>
        Save reviewed folder values
      </button>
      <button disabled={busy} onClick={() => work('effective_folder_variables')}>
        Inspect inherited folder values
      </button>
      <button disabled={busy} onClick={() => work('delete_folder_variables')}>
        Delete exact folder values
      </button>
      {effective && (
        <label>
          Saved inherited values
          <textarea readOnly aria-label="Inherited folder values" value={effective} />
        </label>
      )}
      <details className="info-box">
        <summary>Manage saved folder subtree</summary>
        <p>
          Source: {path}, including descendant saved records. This changes only saved values, NOT
          workspace requests or collection names. For a collection rename, move its saved values
          here separately. Destination collisions refuse. Delete removes descendants too; ancestor
          values may then apply. Nothing sent.
        </p>
        <label>
          Destination saved folder path
          <input
            aria-label="Destination saved folder path"
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              setMove(null);
            }}
          />
        </label>
        {(['rename', 'delete'] as const).map((operation) => (
          <button
            key={operation}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMove(null);
              try {
                setMove(
                  await command('preview_folder_subtree', { source: path, target, operation }),
                );
                setNotice('Saved subtree plan reviewed. No values changed.');
              } catch (e) {
                setNotice(String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {operation === 'rename' ? 'Review saved subtree move' : 'Review saved subtree deletion'}
          </button>
        ))}
        {move && (
          <>
            <p>
              {move.operation === 'rename' ? 'Move' : 'Delete'} {move.affectedFolders} exact saved
              records from {move.source}
              {move.operation === 'rename' ? ' to ' + move.target : ''}. Requests and collection
              names unchanged.
            </p>
            <label>
              Exact resulting saved records
              <textarea
                readOnly
                aria-label="Saved subtree result review"
                value={JSON.stringify(move.snapshot, null, 2)}
              />
            </label>
            <button
              disabled={busy}
              onClick={async () => {
                if (
                  !window.confirm(
                    'Apply reviewed saved-value subtree ' +
                      move.operation +
                      '? Requests and collection names are NOT changed. Nothing sent.',
                  )
                )
                  return;
                setBusy(true);
                try {
                  await command('import_folder_snapshot', {
                    snapshot: move.snapshot,
                    revision: move.revision,
                  });
                  setMove(null);
                  setEffective('');
                  setReview(null);
                  setNotice(
                    'Reviewed saved subtree change applied. Reload values to inspect. Requests unchanged; nothing sent.',
                  );
                } catch (e) {
                  setMove(null);
                  setNotice(String(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Apply reviewed saved subtree change
            </button>
          </>
        )}
      </details>
      <details className="info-box">
        <summary>Transfer project folder values</summary>
        <p>
          Separate plaintext JSON for every saved folder in this project. Export loads values into
          review only. Import replaces ALL project folder records, including records not in the
          snapshot. Empty records remove all values. Requests, workspace folders and environments do
          not change. Nothing sent. Inspect values for secrets before downloading or importing.
        </p>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const result = await command('export_folder_snapshot');
              setSnapshot(JSON.stringify(result, null, 2));
              setReview(null);
              setNotice('Project folder snapshot loaded for review. Nothing downloaded or sent.');
            } catch (e) {
              setNotice(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Load project folder snapshot
        </button>
        <label>
          Review project folder snapshot
          <textarea
            aria-label="Project folder snapshot"
            value={snapshot}
            onChange={(e) => {
              setSnapshot(e.target.value);
              setReview(null);
            }}
          />
        </label>
        <button
          disabled={busy || !snapshot}
          onClick={() => {
            try {
              if (new TextEncoder().encode(snapshot).length > 1100000)
                throw Error('Snapshot too large');
              const x = JSON.parse(snapshot);
              if (
                x.format !== 'intend-folder-values-v1' ||
                !x.records ||
                typeof x.records !== 'object'
              )
                throw Error('Load or enter a valid snapshot first');
              const blob = new Blob([snapshot], { type: 'application/json' }),
                url = URL.createObjectURL(blob),
                a = document.createElement('a');
              a.href = url;
              a.download = 'intend-folder-values.json';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
              setNotice('Reviewed plaintext folder snapshot downloaded. No requests sent.');
            } catch (e) {
              setNotice(String(e));
            }
          }}
        >
          Download reviewed folder snapshot
        </button>
        <button
          disabled={busy || !snapshot}
          onClick={async () => {
            setBusy(true);
            setReview(null);
            try {
              if (new TextEncoder().encode(snapshot).length > 1100000)
                throw Error('Snapshot too large');
              setReview(
                await command('preview_folder_snapshot', { snapshot: JSON.parse(snapshot) }),
              );
              setNotice(
                'Replacement reviewed. Confirm below to replace saved project folder values. Nothing changed yet.',
              );
            } catch (e) {
              setNotice(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Review folder snapshot replacement
        </button>
        {review && (
          <>
            <p>
              Replace {review.existingFolders} saved folder records with {review.incomingFolders}{' '}
              incoming records. Future explicit sends use these values. Workspace requests
              unchanged.
            </p>
            <button
              disabled={busy}
              onClick={async () => {
                if (
                  !window.confirm(
                    'Replace ALL saved project folder values with this reviewed snapshot? Existing values absent from this snapshot will be removed. No request is sent.',
                  )
                )
                  return;
                setBusy(true);
                try {
                  await command('import_folder_snapshot', {
                    snapshot: review.snapshot,
                    revision: review.revision,
                  });
                  setReview(null);
                  setEffective('');
                  setText('[]');
                  setNotice(
                    'Reviewed folder snapshot imported. Reload exact values to inspect. No requests sent.',
                  );
                } catch (e) {
                  setReview(null);
                  setNotice(String(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Replace reviewed project folder values
            </button>
          </>
        )}
      </details>
      <p role="status">{notice}</p>
    </details>
  );
}
