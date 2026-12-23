import { useState, useRef, useEffect } from 'react';
import { Appearance, defaultAppearance, parseAppearanceFile } from '../lib/appearance';
export function AppearanceEditor({
  value,
  onChange,
}: {
  value: Appearance;
  onChange: (a: Appearance) => void;
}) {
  const [draft, setDraft] = useState(JSON.stringify(value, null, 2)),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    generation = useRef(0),
    input = useRef<HTMLInputElement>(null);
  let visual = value;
  try {
    const candidate = JSON.parse(draft);
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      visual = {
        ...value,
        ...Object.fromEntries(
          Object.entries(candidate).filter(([key, v]) =>
            key === 'enabled'
              ? typeof v === 'boolean'
              : key === 'font'
                ? ['system', 'mono', 'serif'].includes(v as string)
                : key === 'codeFont'
                  ? ['system-mono', 'consolas', 'courier'].includes(v as string)
                  : ['background', 'surface', 'text', 'muted', 'border', 'accent'].includes(key) &&
                    typeof v === 'string' &&
                    /^#[0-9a-f]{6}$/i.test(v),
          ),
        ),
      };
    }
  } catch {}
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  return (
    <section className="appearance-editor info-box">
      <h3>Custom appearance</h3>
      <p>
        Choose device-local colors and fonts. Changes are drafts until you apply them. Custom colors
        override the built-in light and dark themes; text contrast is checked before saving.
      </p>
      <div className="appearance-simple">
        <label>
          Color palette
          <input
            aria-label="Use custom palette"
            type="checkbox"
            checked={visual.enabled}
            onChange={(e) => {
              const next = { ...visual, enabled: e.target.checked };
              setDraft(JSON.stringify(next, null, 2));
            }}
          />
          Use a custom palette
        </label>
        {(['background', 'surface', 'text', 'muted', 'border', 'accent'] as const).map((field) => (
          <label key={field}>
            {field[0].toUpperCase() + field.slice(1)}
            <input
              aria-label={'Appearance ' + field}
              type="color"
              value={visual[field]}
              onChange={(e) => {
                const next = { ...visual, [field]: e.target.value };
                setDraft(JSON.stringify(next, null, 2));
                setNotice(
                  'Palette change is a draft. Use Apply appearance to check contrast and save.',
                );
              }}
            />
          </label>
        ))}
        <label>
          Interface font
          <select
            aria-label="Interface font"
            value={visual.font}
            onChange={(e) => {
              const next = { ...visual, font: e.target.value as Appearance['font'] };
              setDraft(JSON.stringify(next, null, 2));
            }}
          >
            {['system', 'mono', 'serif'].map((font) => (
              <option key={font}>{font}</option>
            ))}
          </select>
        </label>
        <label>
          Code font
          <select
            aria-label="Code font"
            value={visual.codeFont}
            onChange={(e) => {
              const next = { ...visual, codeFont: e.target.value as Appearance['codeFont'] };
              setDraft(JSON.stringify(next, null, 2));
            }}
          >
            {['system-mono', 'consolas', 'courier'].map((font) => (
              <option key={font}>{font}</option>
            ))}
          </select>
        </label>
      </div>
      <details>
        <summary>Advanced appearance JSON</summary>
        <label>
          Appearance JSON
          <textarea
            aria-label="Appearance JSON"
            className="appearance-json"
            value={draft}
            onChange={(e) => {
              generation.current++;
              setBusy(false);
              setDraft(e.target.value);
            }}
          />
        </label>
        <small>
          font:system/mono/serif. codeFont:system-mono/consolas/courier. Six-digit hex
          colors.16KBmax. Import loads a draft only. Set enabled:true before applying to use custom
          colors.
        </small>
        <input
          hidden
          ref={input}
          aria-label="Import appearance file"
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const file = e.target.files?.[0],
              revision = ++generation.current;
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            try {
              if (file.size > 16384) throw Error('File exceeds16KB');
              const a = parseAppearanceFile(await file.text());
              if (revision === generation.current) {
                setDraft(JSON.stringify(a, null, 2));
                setNotice('Imported as draft only. Review and Apply.');
              }
            } catch (error) {
              if (revision === generation.current) setNotice(String(error));
            } finally {
              if (revision === generation.current) setBusy(false);
            }
          }}
        />
      </details>
      <div className="appearance-actions">
        <button
          disabled={busy}
          onClick={() => {
            try {
              onChange(parseAppearanceFile(draft));
              setNotice('Appearance applied and saved on this device.');
            } catch (error) {
              setNotice(String(error));
            }
          }}
        >
          Apply appearance
        </button>
        <button
          onClick={() => {
            generation.current++;
            setBusy(false);
            onChange({ ...defaultAppearance });
            setDraft(JSON.stringify(defaultAppearance, null, 2));
            setNotice('Built-in appearance restored.');
          }}
        >
          Reset appearance
        </button>
        <button disabled={busy} onClick={() => input.current?.click()}>
          Import appearance
        </button>
        <button
          onClick={() => {
            try {
              const text = JSON.stringify(parseAppearanceFile(JSON.stringify(value)), null, 2),
                url = URL.createObjectURL(new Blob([text], { type: 'application/json' })),
                a = document.createElement('a');
              a.href = url;
              a.download = 'intend-appearance.json';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
              setNotice('Exported applied palette/font names only,no workspace or credentials.');
            } catch (error) {
              setNotice(String(error));
            }
          }}
        >
          Export applied appearance
        </button>
      </div>
      <p role="status">{notice}</p>
    </section>
  );
}
