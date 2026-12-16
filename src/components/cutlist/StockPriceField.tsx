import { useId, useState } from 'react';
import type { StockOption } from '@/lib/planner/model';

type StockPriceFieldProps = {
  stock: StockOption;
  materialName: string;
  currency: string;
  unit: string;
  onCommit: (cents: number | undefined) => void;
};

const MAX_CENTS = BigInt(Number.MAX_SAFE_INTEGER);
const centsText = (cents: number | undefined) => cents === undefined ? '' : (() => {
  const digits = String(cents).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
})();

// The pure parser is exported for focused tests alongside the field.
// eslint-disable-next-line react-refresh/only-export-components
export function parseStockPriceDraft(value: string): { cents?: number; error?: string } {
  if (value === '') return { cents: undefined };
  const match = /^(\d+)?(?:\.(\d{0,2}))?$/.exec(value);
  if (!match || (match[1] === undefined && !match[2])) return { error: 'Enter a price with digits and an optional decimal point, followed by up to two decimal places.' };
  const whole = match[1] ?? '0';
  const fraction = (match[2] ?? '').padEnd(2, '0');
  const cents = BigInt(whole) * 100n + BigInt(fraction || '0');
  if (cents > MAX_CENTS) return { error: 'Price is too large to save safely.' };
  return { cents: Number(cents) };
}

export function StockPriceField({ stock, materialName, currency, unit, onCommit }: StockPriceFieldProps) {
  const id = useId();
  const helpId = `${id}-help`;
  const statusId = `${id}-status`;
  const errorId = `${id}-error`;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const label = `Stock price · ${materialName} · ${stock.name} · ${currency} per ${unit}`;
  const focus = () => { if (!editing) { setDraft(centsText(stock.price?.cents)); setError(''); setEditing(true); } };
  const commit = () => {
    if (!editing) return;
    const parsed = parseStockPriceDraft(draft);
    if (parsed.error) { setError(parsed.error); return; }
    setEditing(false); setError('');
    if (parsed.cents !== stock.price?.cents) onCommit(parsed.cents);
  };
  const describedBy = [helpId, editing ? statusId : undefined, error ? errorId : undefined].filter(Boolean).join(' ');
  return <div className="number-field stock-price-field" style={{ gridColumn: '1 / -1', minWidth: 0, overflowWrap: 'anywhere' }}>
    <label htmlFor={`${id}-input`}>{label}</label>
    <input id={`${id}-input`} className="stock-price-input" type="text" inputMode="decimal" value={editing ? draft : centsText(stock.price?.cents)} aria-label={label} aria-describedby={describedBy} aria-invalid={!!error} style={{ boxSizing: 'border-box', width: '100%', minWidth: 0, height: 36, border: `1px solid var(--pp-${error ? 'danger' : 'border'})`, borderRadius: 6, padding: '6px 9px', background: 'var(--pp-input-bg, var(--pp-surface))', color: 'var(--pp-text)', fontFamily: 'inherit', fontSize: 12, fontVariantNumeric: 'tabular-nums' }} onFocus={focus} onChange={event => { setEditing(true); setDraft(event.target.value); setError(''); }} onBlur={commit} onKeyDown={event => {
      if (event.key === 'Enter') { event.preventDefault(); commit(); }
      if (event.key === 'Escape') { event.preventDefault(); setDraft(centsText(stock.price?.cents)); setError(''); setEditing(true); }
    }}/>
    <small id={helpId} className="field-help">{stock.price?.cents === 0 ? 'Zero entered. Only owned quantity can be used without a positive price.' : stock.price === undefined ? 'Price unknown. Only owned quantity can be used without a positive price.' : 'A positive price is saved for planning.'}</small>
    {editing && <small id={statusId} className="field-help">Editing price · plan uses last saved input</small>}
    {error && <small id={errorId} className="field-error" role="alert" style={{ display: 'block', margin: 0, color: 'var(--pp-danger)', lineHeight: 1.5 }}>{error}</small>}
  </div>;
}
