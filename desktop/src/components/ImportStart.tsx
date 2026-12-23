import { useRef, useState } from 'react';
import { ClipboardPaste, FolderOpen, Upload } from 'lucide-react';
import { ImportMark, type ImportFormat } from './WorkspaceMarks';

export function ImportStart({
  onFiles,
  onFolder,
  onPaste,
  children,
}: {
  onFiles: () => void;
  onFolder: () => void;
  onPaste: (source: string) => Promise<void>;
  children: React.ReactNode;
}) {
  const [source, setSource] = useState('');
  const pasteInput = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="import-start">
      <button className="import-drop-target" onClick={onFiles} disabled={busy}>
        <Upload size={18} aria-hidden="true" />
        <span>
          <strong>Choose or drop collection files</strong>
          <small>JSON, YAML, Bruno, HAR, or ZIP</small>
        </span>
      </button>
      <div className="import-formats" aria-label="Recognized formats">
        {(['postman', 'insomnia', 'openapi', 'curl'] as ImportFormat[]).map((format) => (
          <button
            key={format}
            type="button"
            disabled={busy}
            onClick={() => (format === 'curl' ? pasteInput.current?.focus() : onFiles())}
          >
            <ImportMark format={format} />
          </button>
        ))}
      </div>
      <label className="import-paste">
        <span>
          <ClipboardPaste size={15} aria-hidden="true" /> Paste a collection or cURL command
        </span>
        <textarea
          ref={pasteInput}
          aria-label="Import source"
          placeholder="Paste collection JSON, OpenAPI YAML, or curl …"
          value={source}
          disabled={busy}
          onChange={(event) => {
            setSource(event.target.value);
            setError('');
          }}
        />
      </label>
      {error && (
        <p className="import-inline-error" role="alert">
          {error}
        </p>
      )}
      <div className="import-alternatives">
        <button
          className="primary"
          disabled={busy || !source.trim()}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await onPaste(source);
            } catch (reason) {
              setError(reason instanceof Error ? reason.message : String(reason));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Reading source…' : 'Review pasted source'}
        </button>
        <button onClick={onFolder} disabled={busy}>
          <FolderOpen size={14} aria-hidden="true" /> Choose folder
        </button>
        {children}
      </div>
    </div>
  );
}
