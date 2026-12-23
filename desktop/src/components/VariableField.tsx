import React, { useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type VariableHint = { name: string; source: string; secret?: boolean };
export const VariableHints = React.createContext<VariableHint[] | null>(null);

type Field = HTMLInputElement | HTMLTextAreaElement;
type FieldProps = {
  value: string;
  onValue: (value: string) => void;
  label: string;
  placeholder?: string;
  title?: string;
  type?: 'text' | 'password';
  multiline?: boolean;
  invalid?: boolean;
  className?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
};

export function VariableField({
  value, onValue, label, placeholder, title, type = 'text', multiline, invalid, className, inputRef,
}: FieldProps) {
  const variables = useContext(VariableHints);
  const listId = useId();
  const [cursor, setCursor] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState({ left: 0, top: 0, width: 240, above: false });
  const field = useRef<Field | null>(null);
  const prefix = cursor === null ? null : value.slice(0, cursor).match(/\{\{([^{}\s]*)$/);
  const typed = prefix?.[1] ?? '';
  const matches = prefix && variables ? variables.filter(
    (item) => item.name.toLowerCase().startsWith(typed.toLowerCase()),
  ).slice(0, 6) : [];
  const show = Boolean(prefix && variables && type !== 'password');
  const selected = Math.min(active, Math.max(0, matches.length - 1));

  function locate(element: Field) {
    if (type === 'password' || !variables) return;
    const next = element.selectionStart;
    setCursor(next);
    setActive(0);
    if (next === null || !/\{\{[^{}\s]*$/.test(element.value.slice(0, next))) return;
    const bounds = element.getBoundingClientRect();
    const width = Math.min(Math.max(210, bounds.width), 300, window.innerWidth - 16);
    const above = bounds.bottom + 190 > window.innerHeight && bounds.top > 190;
    setPosition({
      above,
      left: Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8)),
      top: above ? bounds.top - 5 : bounds.bottom + 4,
      width,
    });
  }

  useEffect(() => {
    if (!show) return;
    const close = () => setCursor(null);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [show]);

  function insert(hint: VariableHint) {
    if (cursor === null || !prefix) return;
    const start = cursor - prefix[0].length;
    const suffix = value.slice(cursor);
    const remainder = suffix.replace(/^[A-Za-z0-9_.-]*\}\}/, '');
    const placeholder = `{{${hint.name}}}`;
    onValue(value.slice(0, start) + placeholder + remainder);
    setCursor(null);
    requestAnimationFrame(() => field.current?.setSelectionRange(
      start + placeholder.length, start + placeholder.length,
    ));
  }

  const props = {
    'aria-label': label,
    'aria-invalid': invalid || undefined,
    'aria-controls': show ? listId : undefined,
    'aria-activedescendant': show && matches.length ? `${listId}-${selected}` : undefined,
    'aria-autocomplete': variables && type !== 'password' ? 'list' as const : undefined,
    className,
    placeholder,
    title,
    value,
    spellCheck: false,
    onChange: (event: React.ChangeEvent<Field>) => {
      onValue(event.currentTarget.value);
      locate(event.currentTarget);
    },
    onSelect: (event: React.SyntheticEvent<Field>) => locate(event.currentTarget),
    onBlur: () => setCursor(null),
    onKeyDown: (event: React.KeyboardEvent<Field>) => {
      if (!show || event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setCursor(null);
      } else if (matches.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        setActive((selected + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
      } else if (matches.length && event.key === 'Enter') {
        event.preventDefault();
        insert(matches[selected]);
      }
    },
  };

  return (
    <>
      {multiline ? (
        <textarea {...props} ref={(element) => { field.current = element; }} />
      ) : (
        <input {...props} ref={(element) => {
          field.current = element;
          if (inputRef) inputRef.current = element;
        }} type={type} autoComplete="off" />
      )}
      {show && createPortal(
        <div className="variable-choices" style={{
          left: position.left,
          top: position.top,
          width: position.width,
          transform: position.above ? 'translateY(-100%)' : undefined,
        }}>
          <div role="listbox" aria-label="Request variables" id={listId}>
            {matches.map((hint, i) => (
              <div id={`${listId}-${i}`} key={hint.name} role="option"
                aria-selected={i === selected} onPointerMove={() => setActive(i)}
                onMouseDown={(event) => event.preventDefault()} onClick={() => insert(hint)}>
                <code>{hint.name}</code>
                <small>{hint.source}{hint.secret ? ' · Secret' : ''}</small>
              </div>
            ))}
          </div>
          {!matches.length && <span role="status">No matching variable definition</span>}
        </div>, document.body,
      )}
    </>
  );
}
