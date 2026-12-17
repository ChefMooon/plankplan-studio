import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Select, type SelectOption } from './select';

const options: SelectOption[] = [
  { value: 'first', label: 'First' },
  { value: 'blocked', label: 'Unavailable', disabled: true },
  { value: 'last', label: 'Last' },
];

describe('Select', () => {
  it('preserves ordinary pointer selection and exposes its description', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<><p id="hint">Choose a stock size.</p><Select aria-label="Stock size" aria-describedby="hint" value="first" onValueChange={onValueChange} options={options}/></>);
    const trigger = screen.getByRole('combobox', { name: 'Stock size' });
    expect(trigger).toHaveAttribute('aria-describedby', 'hint');
    await user.tab();
    await user.click(trigger);
    await user.click(screen.getByRole('option', { name: 'Last' }));
    expect(onValueChange).toHaveBeenCalledWith('last');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps a disabled selected value while initially activating the first enabled option', async () => {
    const user = userEvent.setup();
    render(<Select aria-label="Stock" value="blocked" onValueChange={vi.fn()} options={options}/>);
    const trigger = screen.getByRole('combobox', { name: 'Stock' });
    expect(trigger).toHaveTextContent('Unavailable');
    await user.tab();
    await user.keyboard('{ArrowDown}');
    expect(trigger).toHaveAttribute('aria-activedescendant');
    const activeId = trigger.getAttribute('aria-activedescendant');
    expect(document.getElementById(activeId!)).toHaveAccessibleName('First');
    expect(screen.getByRole('option', { name: 'Unavailable' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('option', { name: 'Unavailable' })).toHaveAttribute('aria-selected', 'true');
  });

  it('skips disabled options with arrows, Home and End, and cannot activate one', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Select aria-label="Stock" value="first" onValueChange={onValueChange} options={options}/>);
    const trigger = screen.getByRole('combobox', { name: 'Stock' });
    await user.tab();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{ArrowDown}');
    expect(document.getElementById(trigger.getAttribute('aria-activedescendant')!)).toHaveAccessibleName('Last');
    await user.keyboard('{Home}');
    expect(document.getElementById(trigger.getAttribute('aria-activedescendant')!)).toHaveAccessibleName('First');
    await user.keyboard('{End}');
    expect(document.getElementById(trigger.getAttribute('aria-activedescendant')!)).toHaveAccessibleName('Last');
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('first');
    expect(onValueChange).not.toHaveBeenCalledWith('blocked');

    onValueChange.mockClear();
    await user.click(trigger);
    const disabledOption = screen.getByRole('option', { name: 'Unavailable' });
    await user.click(disabledOption);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  it('reconciles active options when they become disabled or are removed while open', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const initialOptions: SelectOption[] = [
      { value: 'first', label: 'First' },
      { value: 'middle', label: 'Middle' },
      { value: 'last', label: 'Last' },
    ];
    const { rerender } = render(<Select aria-label="Stock" value="first" onValueChange={onValueChange} options={initialOptions}/>);
    const trigger = screen.getByRole('combobox', { name: 'Stock' });
    await user.tab();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(document.getElementById(trigger.getAttribute('aria-activedescendant')!)).toHaveAccessibleName('Middle');

    const updatedOptions = [initialOptions[0], { ...initialOptions[1], disabled: true }, initialOptions[2]];
    rerender(<Select aria-label="Stock" value="first" onValueChange={onValueChange} options={updatedOptions}/>);
    const disabledMiddle = screen.getByRole('option', { name: 'Middle' });
    const first = screen.getByRole('option', { name: 'First' });
    expect(disabledMiddle).toHaveAttribute('aria-disabled', 'true');
    expect(disabledMiddle).not.toHaveAttribute('data-active', 'true');
    expect(first).toHaveAttribute('data-active', 'true');
    expect(document.getElementById(trigger.getAttribute('aria-activedescendant')!)).toHaveAccessibleName('First');

    await user.keyboard('{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('first');
    expect(onValueChange).not.toHaveBeenCalledWith('middle');
    onValueChange.mockClear();

    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(document.getElementById(trigger.getAttribute('aria-activedescendant')!)).toHaveAccessibleName('Last');
    await user.keyboard(' ');
    expect(onValueChange).toHaveBeenCalledWith('last');
    expect(onValueChange).not.toHaveBeenCalledWith('middle');

    onValueChange.mockClear();
    await user.click(trigger);
    await user.keyboard('{ArrowDown}');
    rerender(<Select aria-label="Stock" value="first" onValueChange={onValueChange} options={updatedOptions.slice(0, 2)}/>);
    expect(screen.queryByRole('option', { name: 'Last' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'First' })).toHaveAttribute('data-active', 'true');
    expect(document.getElementById(trigger.getAttribute('aria-activedescendant')!)).toHaveAccessibleName('First');
    await user.keyboard('{End}');
    expect(document.getElementById(trigger.getAttribute('aria-activedescendant')!)).toHaveAccessibleName('First');
    await user.keyboard('{Enter}');
    expect(onValueChange).not.toHaveBeenCalledWith('last');
  });

  it('keeps an all-disabled list open without an active option or activation loop', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Select aria-label="Stock" value="a" onValueChange={onValueChange} options={[{ value: 'a', label: 'A', disabled: true }, { value: 'b', label: 'B', disabled: true }]}/>);
    const trigger = screen.getByRole('combobox', { name: 'Stock' });
    await user.tab();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{ArrowDown}{ArrowUp}{Home}{End}{Enter}');
    await user.keyboard(' ');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).not.toHaveAttribute('aria-activedescendant');
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('activates the enabled keyboard option with Space', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Select aria-label="Stock" value="first" onValueChange={onValueChange} options={options}/>);
    const trigger = screen.getByRole('combobox', { name: 'Stock' });
    await user.tab();
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    expect(onValueChange).toHaveBeenCalledWith('first');
    expect(onValueChange).not.toHaveBeenCalledWith('blocked');
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('dismisses with Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<><Select aria-label="Stock" value="first" onValueChange={vi.fn()} options={options}/><button>After</button></>);
    const trigger = screen.getByRole('combobox', { name: 'Stock' });
    await user.click(trigger);
    await waitFor(() => expect(screen.getByRole('listbox')).toBeVisible());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
    expect(trigger).toHaveFocus();
  });
});
