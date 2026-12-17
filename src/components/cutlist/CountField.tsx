import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import { NumberStepper } from '@/components/ui/number-stepper';

interface CountFieldProps {
  id: string;
  label: string;
  displayLabel?: string;
  value: number | undefined;
  min: 0 | 1;
  optional?: boolean;
  resetKey: string | number;
  resetIdentity?: symbol;
  onCommit: (value: number | undefined) => void;
}

function parseCount(raw: string, min: number, optional: boolean): number | undefined | null {
  if (optional && raw === '') return undefined;
  if (!/^[0-9]+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= min && value <= 10000 ? value : null;
}

function CountFieldInner({ id, label, displayLabel = label, value, min, optional = false, resetKey, onCommit }: CountFieldProps) {
  const committed = value === undefined ? '' : String(value);
  const [draft, setDraft] = useState(committed);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState(false);
  const draftRef = useRef(draft);
  const committedRef = useRef(committed);
  const dirtyRef = useRef(false);
  const activeDragRef = useRef(false);
  const invalidatedDragRef = useRef(false);
  const errorId = `${id}-error`;
  const pendingId = `${id}-pending`;

  useEffect(() => {
    if (committed !== committedRef.current && activeDragRef.current) invalidatedDragRef.current = true;
    committedRef.current = committed;
    if (!dirtyRef.current) {
      draftRef.current = committed;
      setDraft(committed);
      setError(false);
    }
  }, [committed]);
  const fail = () => setError(true);
  const commit = (next: number | undefined) => {
    const nextRaw = next === undefined ? '' : String(next);
    if (nextRaw !== committedRef.current) onCommit(next);
    committedRef.current = nextRaw;
    draftRef.current = nextRaw;
    dirtyRef.current = false;
    setDraft(nextRaw);
    setDirty(false);
    setError(false);
  };
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    draftRef.current = raw;
    dirtyRef.current = raw !== committedRef.current;
    setDraft(raw);
    setDirty(dirtyRef.current);
    setError(false);
  };
  const handleStep = (candidate: number | null) => {
    if (invalidatedDragRef.current) return;
    const current = parseCount(draftRef.current, min, optional);
    if (current === null) { fail(); return; }
    if (candidate === null) {
      if (!optional || current === undefined) return;
      commit(undefined);
      return;
    }
    if (!Number.isSafeInteger(candidate) || candidate < min || candidate > 10000) { fail(); return; }
    commit(candidate);
  };
  const guardPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !(event.target as HTMLElement).closest('.number-stepper-grip')) return;
    if (parseCount(draftRef.current, min, optional) === null) {
      event.preventDefault();
      event.stopPropagation();
      fail();
      return;
    }
    activeDragRef.current = true;
    invalidatedDragRef.current = false;
  };
  const finishDrag = () => {
    activeDragRef.current = false;
    invalidatedDragRef.current = false;
  };
  const describedBy = [dirty ? pendingId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined;
  const message = optional
    ? 'Enter a whole number from 0 to 10000, or leave blank for no limit.'
    : `Enter a whole number from ${min} to 10000.`;

  const pendingName = label.startsWith('Part quantity') ? 'quantity' : label.startsWith('Owned') ? 'owned quantity' : 'purchase limit';
  return <div className="number-field count-field" onPointerDownCapture={guardPointer} onPointerUpCapture={finishDrag} onPointerCancelCapture={finishDrag} onLostPointerCaptureCapture={finishDrag}>
    <div className="count-field-control">
    <label htmlFor={id}>{displayLabel}</label>
    <NumberStepper
      key={`${id}:${resetKey}`}
      id={id}
      aria-label={label}
      aria-invalid={error || undefined}
      aria-describedby={describedBy}
      type="text"
      inputMode="numeric"
      min={min}
      max={10000}
      step={1}
      fineStep={1}
      emptyStepFrom={optional ? 1 : undefined}
      value={draft}
      onChange={onChange}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          const latest = committedRef.current;
          draftRef.current = latest;
          dirtyRef.current = false;
          setDraft(latest);
          setDirty(false);
          setError(false);
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          const parsed = parseCount(draftRef.current, min, optional);
          if (parsed === null) fail(); else commit(parsed);
          return;
        }
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(event.key) && parseCount(draftRef.current, min, optional) === null) {
          event.preventDefault();
          fail();
        }
      }}
      onBlur={() => {
        const parsed = parseCount(draftRef.current, min, optional);
        if (parsed === null) fail(); else commit(parsed);
      }}
      onStep={handleStep}
    />
    </div>
    {(dirty || error) && <div className="count-field-feedback">
      {dirty && <p id={pendingId} className="field-help">Editing {pendingName} · plan uses the previous value</p>}
      {error && <p id={errorId} className="field-error" role="alert">{message}</p>}
    </div>}
  </div>;
}

export function CountField(props: CountFieldProps) {
  const [resetState, setResetState] = useState({ key: props.resetKey, identity: props.resetIdentity, generation: 0 });
  if (resetState.key !== props.resetKey || resetState.identity !== props.resetIdentity) {
    setResetState({ key: props.resetKey, identity: props.resetIdentity, generation: resetState.generation + 1 });
  }
  return <CountFieldInner key={`${props.id}:${resetState.generation}`} {...props} />;
}
