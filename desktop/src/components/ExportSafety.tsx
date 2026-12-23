import { useEffect, useState } from 'react';
import { scanExport, replaceExportFinding } from '../lib/export-safety';
import type { ExportSafety as Report } from '../lib/export-safety';
export function ExportSafety({
  text,
  onChange,
  onApprove,
}: {
  text: string;
  onChange: (s: string) => void;
  onApprove: (s: string) => void;
}) {
  const [report, setReport] = useState<Report | null>(null),
    [anchor, setAnchor] = useState(''),
    [notice, setNotice] = useState(''),
    [approved, setApproved] = useState(false);
  useEffect(() => {
    setReport(null);
    setAnchor('');
    setApproved(false);
    onApprove('');
  }, [text]);
  const current = anchor === text && report;
  return (
    <section className="export-safety info-box" aria-label="Actual export safety review">
      <h3>Check this export copy</h3>
      <p>
        This runs local candidate checks on the exact JSON below. No upload, model or workspace
        change. Possible credentials/private data are not confirmed secrets. Review all values
        yourself, including ordinary paths, IDs, notes and saved folder values.
      </p>
      <button
        onClick={() => {
          setApproved(false);
          onApprove('');
          try {
            setReport(scanExport(text));
            setAnchor(text);
            setNotice(
              'Exact export copy checked locally. Findings contain paths/codes only, not values.',
            );
          } catch (e) {
            setReport(null);
            setAnchor('');
            setNotice(String(e));
          }
        }}
      >
        Scan exact export copy
      </button>
      {current && (
        <>
          <p role="status">
            Coverage: {report.state}. {report.stringsChecked} strings / {report.nodesChecked} nodes
            / {report.bytesChecked} string bytes inspected. {report.findings.length} candidate
            findings. No findings is not a privacy pass.
          </p>
          <ul>
            {report.limits.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          {report.findings.map((f) => (
            <div className="security-finding" key={f.path}>
              <strong>{f.path}</strong>
              <p>{f.codes.join(', ')}</p>
              <button
                onClick={() => {
                  try {
                    const updated = replaceExportFinding(text, f.path);
                    onApprove('');
                    setApproved(false);
                    onChange(updated);
                    setNotice(
                      'Candidate string cleared in export copy only. Review changed JSON and scan again.',
                    );
                  } catch (e) {
                    setNotice(
                      String(e) + ' Edit the export JSON manually; no replacement applied.',
                    );
                  }
                }}
              >
                Clear candidate at {f.path}
              </button>
            </div>
          ))}
          <label>
            <input
              type="checkbox"
              aria-label="Approve exact export safety review"
              checked={approved}
              onChange={(e) => {
                setApproved(e.target.checked);
                onApprove(e.target.checked ? text : '');
              }}
            />
            I reviewed this exact export JSON, findings and unscanned/heuristic limits. Download
            locally only.
          </label>
        </>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}
