import { useState } from 'react';
import { workspacePacks } from '../lib/extension-pack';
import type { WorkspacePack } from '../lib/extension-pack';
export function WorkspacePacksEditor({
  value,
  onChange,
  disabled,
}: {
  value: WorkspacePack[];
  onChange: (v: WorkspacePack[]) => void;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState(JSON.stringify(value, null, 2)),
    [review, setReview] = useState<WorkspacePack[] | null>(null),
    [notice, setNotice] = useState('');
  return (
    <details className="info-box">
      <summary>Workspace assertion packs</summary>
      <p>
        Saved data-only presets, no executable plugins/hooks or automatic application. Up to30
        packs/256KB total; each version1,name,assertions pack up to100 assertions/64KB. Expected
        values may be private. Included in ordinary workspace save/export/directory snapshots and
        import review. Conflicting same-name imports refuse. Apply updates the editor only; Save
        separately. Select a pack under request Tests, then review its before/after before
        appending.
      </p>
      <label>
        Workspace pack definitions
        <textarea
          aria-label="Workspace pack definitions"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setReview(null);
          }}
        />
      </label>
      <button
        disabled={disabled}
        onClick={() => {
          try {
            const parsed = workspacePacks(JSON.parse(draft));
            setReview(parsed);
            setNotice('Replacement reviewed. No workspace change yet.');
          } catch (e) {
            setReview(null);
            setNotice(String(e));
          }
        }}
      >
        Review workspace packs
      </button>
      {review && (
        <>
          <label>
            Reviewed workspace pack replacement
            <textarea
              readOnly
              aria-label="Workspace packs replacement"
              value={JSON.stringify({ before: value, after: review }, null, 2)}
            />
          </label>
          <button
            disabled={disabled}
            onClick={() => {
              onChange(review);
              setReview(null);
              setNotice(
                'Workspace packs changed in editor only. Save separately. No request sent or assertions applied.',
              );
            }}
          >
            Apply reviewed workspace packs
          </button>
        </>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
