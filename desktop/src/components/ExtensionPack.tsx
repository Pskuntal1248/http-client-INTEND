import { useState, useRef } from 'react';
import type { ApiRequest, Assertion } from '../types';
import { assertionPack } from '../lib/extension-pack';
import type { WorkspacePack } from '../lib/extension-pack';
export function ExtensionPack({
  request,
  packs,
  onApply,
  onExpand,
}: {
  packs: WorkspacePack[];
  request: ApiRequest;
  onExpand: () => void;
  onApply: (a: Assertion[]) => void;
}) {
  const [text, setText] = useState(
      '{"version":1,"name":"Local checks","assertions":[{"target":"status","operator":"equals","expected":"200"}]}',
    ),
    [review, setReview] = useState(''),
    [notice, setNotice] = useState('');
  const snapshot = useRef<ApiRequest | null>(null);
  const prepare = () => {
    try {
      const p = assertionPack(text);
      if (request.assertions.length + p.assertions.length > 1000)
        throw Error('Combined1000assertionlimit');
      snapshot.current = request;
      setReview(
        JSON.stringify(
          {
            name: p.name,
            before: request.assertions,
            after: [...request.assertions, ...p.assertions],
          },
          null,
          2,
        ),
      );
      setNotice('Full before/after prepared. No request changed or sent.');
    } catch (e) {
      setReview('');
      setNotice(String(e));
    }
  };
  return (
    <details
      className="info-box folder-variable-editor"
      onToggle={(e) => {
        if (e.currentTarget.open) onExpand();
      }}
    >
      <summary>Data-only assertion extension pack</summary>
      <p>
        Paste version1,name,assertions JSON. Local data only, no
        plugins/scripts/hooks/network/model/filesystem access. Up to100 rows/64KB. Expected values
        may be private and persist if you save the request. Unknown fields/operators refuse;
        schema/JSONPath use existing bounded runtime subsets,not fullconformance. Review every
        assertion and destination before a later explicit Send.
      </p>
      <label>
        Workspace pack
        <select
          aria-label="Workspace assertion pack"
          defaultValue=""
          onChange={(e) => {
            const pack = packs.find((p) => p.name === e.target.value);
            if (pack) {
              setText(JSON.stringify(pack, null, 2));
              setReview('');
              setNotice('Workspace pack loaded into draft only. Review additions separately.');
            }
          }}
        >
          <option value="">Choose saved pack</option>
          {packs.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Pack JSON
        <textarea
          aria-label="Assertion extension pack"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setReview('');
          }}
        />
      </label>
      <button onClick={prepare}>Review pack additions</button>
      {review && (
        <>
          <label>
            Full before and after
            <textarea readOnly aria-label="Assertion pack before and after" value={review} />
          </label>
          <button
            onClick={() => {
              try {
                if (snapshot.current !== request)
                  throw Error('Request changed. Prepare full review again.');
                const p = assertionPack(text);
                if (request.assertions.length + p.assertions.length > 1000)
                  throw Error('Combined1000assertionlimit');
                onApply(p.assertions);
                setReview('');
                setNotice('Assertions appended locally. Save and Send are separate.');
              } catch (e) {
                setNotice(String(e));
              }
            }}
          >
            Append reviewed pack assertions
          </button>
        </>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
