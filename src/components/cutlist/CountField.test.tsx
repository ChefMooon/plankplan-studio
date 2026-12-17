import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CountField } from './CountField';

const ownedLabel = 'Owned quantity · 2: Maple · 1: 8 ft';

describe('CountField', () => {
  it('keeps typing pending and commits a valid stepped draft exactly once', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<CountField id="qty" label="Part quantity · 1: Shelf" displayLabel="Qty" value={2} min={1} resetKey={0} onCommit={onCommit} />);
    const input = screen.getByRole('textbox', { name: 'Part quantity · 1: Shelf' });
    expect(screen.getByRole('button', { name: 'Increase Part quantity · 1: Shelf' })).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, '9');
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText('Editing quantity · plan uses the previous value')).toBeInTheDocument();
    expect(input).toHaveAccessibleDescription('Editing quantity · plan uses the previous value');
    await user.keyboard('{ArrowUp}');
    expect(input).toHaveValue('10');
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenLastCalledWith(10);
  });

  it('blocks invalid keyboard, button, and initial drag steps while retaining an associated correction error', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<CountField id="owned" label={ownedLabel} value={3} min={0} resetKey={0} onCommit={onCommit} />);
    const input = screen.getByRole('textbox', { name: ownedLabel });
    await user.clear(input);
    await user.type(input, '2.9');
    await user.keyboard('{ArrowUp}');
    expect(input).toHaveValue('2.9');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(/Editing owned quantity.*Enter a whole number from 0 to 10000/);
    expect(screen.getByText('Editing owned quantity · plan uses the previous value')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a whole number from 0 to 10000');
    await user.click(screen.getByRole('button', { name: `Increase ${ownedLabel}` }));
    expect(input).toHaveValue('2.9');
    const grip = screen.getByRole('button', { name: `Drag to adjust ${ownedLabel}` });
    fireEvent.pointerDown(grip, { pointerId: 8, button: 0, clientY: 100 });
    fireEvent.pointerMove(grip, { pointerId: 8, clientY: 84 });
    expect(input).toHaveValue('2.9');
    expect(onCommit).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(input).toHaveValue('3');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('uses the latest externally committed baseline when Escape cancels a dirty draft', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    const view = render(<CountField id="count" label={ownedLabel} value={3} min={0} resetKey="session-1" onCommit={onCommit} />);
    const input = screen.getByRole('textbox', { name: ownedLabel });
    await user.clear(input);
    await user.type(input, '7');
    view.rerender(<CountField id="count" label={ownedLabel} value={4} min={0} resetKey="session-1" onCommit={onCommit} />);
    await user.keyboard('{Escape}');
    expect(input).toHaveValue('4');
    expect(screen.queryByText(/Editing/)).not.toBeInTheDocument();
  });

  it('commits once on Enter despite blur and leaves optional blank absent', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<CountField id="limit" label="Purchase limit · 1: Maple · 1: 8 ft" value={9999} min={0} optional resetKey={0} onCommit={onCommit} />);
    const input = screen.getByRole('textbox', { name: 'Purchase limit · 1: Maple · 1: 8 ft' });
    await user.clear(input);
    await user.type(input, '10000{Enter}');
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenLastCalledWith(10000);
    await user.tab();
    expect(onCommit).toHaveBeenCalledTimes(1);
    await user.clear(input);
    await user.tab();
    expect(onCommit).toHaveBeenLastCalledWith(undefined);
    expect(onCommit).toHaveBeenCalledTimes(2);
  });

  it('keeps a blank optional limit blank on decrement and initializes it to one on increment', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<CountField id="blank-limit" label="Purchase limit · 1: Maple · 1: 8 ft" value={undefined} min={0} optional resetKey={0} onCommit={onCommit} />);
    const input = screen.getByRole('textbox', { name: 'Purchase limit · 1: Maple · 1: 8 ft' });
    await user.click(screen.getByRole('button', { name: 'Decrease Purchase limit · 1: Maple · 1: 8 ft' }));
    expect(input).toHaveValue('');
    expect(onCommit).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Increase Purchase limit · 1: Maple · 1: 8 ft' }));
    expect(input).toHaveValue('1');
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(1);
  });

  it.each([
    { label: 'required minimum rejects blank and zero', value: 1, min: 1 as const, raw: '', error: /from 1 to 10000/ },
    { label: 'required range rejects zero', value: 1, min: 1 as const, raw: '0', error: /from 1 to 10000/ },
    { label: 'stock range rejects values over 10000', value: 0, min: 0 as const, raw: '10001', error: /from 0 to 10000/ },
    { label: 'stock range rejects huge digits', value: 0, min: 0 as const, raw: '9'.repeat(400), error: /from 0 to 10000/ },
    { label: 'optional range accepts blank as no limit', value: 0, min: 0 as const, raw: '', error: null },
  ])('validates $label', async ({ value, min, raw, error }) => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    const optional = min === 0 && raw === '';
    render(<CountField id="range" label="Purchase limit · 1: Maple · 1: 8 ft" value={value} min={min} optional={optional} resetKey={0} onCommit={onCommit} />);
    const input = screen.getByRole('textbox', { name: 'Purchase limit · 1: Maple · 1: 8 ft' });
    await user.clear(input);
    if (raw) await user.type(input, raw);
    await user.tab();
    if (error) {
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input).toHaveAccessibleDescription(error);
      expect(onCommit).not.toHaveBeenCalled();
    } else {
      expect(input).toHaveValue('');
      expect(onCommit).toHaveBeenCalledWith(undefined);
      expect(input).not.toHaveAttribute('aria-invalid');
    }
  });

  it('does not write repeatedly at the upper or lower bound', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    const view = render(<CountField id="bound" label="Owned quantity · 1: Oak · 1: 6 ft" value={10000} min={0} resetKey={0} onCommit={onCommit} />);
    const input = screen.getByRole('textbox', { name: 'Owned quantity · 1: Oak · 1: 6 ft' });
    const increment = screen.getByRole('button', { name: 'Increase Owned quantity · 1: Oak · 1: 6 ft' });
    await user.click(increment);
    await user.click(increment);
    await user.keyboard('{ArrowUp}');
    expect(input).toHaveValue('10000');
    expect(onCommit).not.toHaveBeenCalled();
    view.rerender(<CountField id="bound" label="Owned quantity · 1: Oak · 1: 6 ft" value={0} min={0} resetKey={0} onCommit={onCommit} />);
    onCommit.mockClear();
    const lowerInput = screen.getByRole('textbox', { name: 'Owned quantity · 1: Oak · 1: 6 ft' });
    await user.click(screen.getByRole('button', { name: 'Decrease Owned quantity · 1: Oak · 1: 6 ft' }));
    expect(lowerInput).toHaveValue('0');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it.each(['reset', 'external replacement'])('invalidates a captured drag after %s', async reason => {
    const onCommit = vi.fn();
    const label = 'Owned quantity · 2: Maple · 1: 8 ft';
    const { rerender } = render(<CountField id="gesture" label={label} value={2} min={0} resetKey="session-1" onCommit={onCommit} />);
    const grip = screen.getByRole('button', { name: `Drag to adjust ${label}` });
    fireEvent.pointerDown(grip, { pointerId: 11, button: 0, clientY: 100 });
    if (reason === 'reset') {
      rerender(<CountField id="gesture" label={label} value={2} min={0} resetKey="session-2" onCommit={onCommit} />);
    } else {
      rerender(<CountField id="gesture" label={label} value={8} min={0} resetKey="session-1" onCommit={onCommit} />);
    }
    fireEvent.pointerMove(screen.getByRole('button', { name: `Drag to adjust ${label}` }), { pointerId: 11, clientY: 76 });
    fireEvent.pointerUp(screen.getByRole('button', { name: `Drag to adjust ${label}` }), { pointerId: 11 });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: label })).toHaveValue(reason === 'reset' ? '2' : '8');
  });

  it('resets drafts when same-description session symbols have different identities', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    const sessionA = Symbol('project-session');
    const sessionB = Symbol('project-session');
    expect(sessionA).not.toBe(sessionB);
    const label = 'Owned stock quantity · 1: Maple · 1: 8 ft';
    const { rerender } = render(<CountField id="same-project" label={label} value={4} min={0} resetKey="project:0" resetIdentity={sessionA} onCommit={onCommit} />);
    const input = screen.getByRole('textbox', { name: label });
    await user.clear(input);
    await user.type(input, '9');
    expect(input).toHaveValue('9');
    rerender(<CountField id="same-project" label={label} value={4} min={0} resetKey="project:0" resetIdentity={sessionB} onCommit={onCommit} />);
    expect(screen.getByRole('textbox', { name: label })).toHaveValue('4');
    expect(screen.queryByText(/Editing/)).not.toBeInTheDocument();
    expect(onCommit).not.toHaveBeenCalled();
  });
});
