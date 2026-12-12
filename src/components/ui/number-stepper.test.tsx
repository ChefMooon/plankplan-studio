import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { NumberStepper } from './number-stepper';

function SteppedHarness({
  initial = '2',
  step = 1,
  fineStep,
  min = 0,
  max,
  emptyStepFrom,
}: {
  initial?: string;
  step?: number;
  fineStep?: number;
  min?: number;
  max?: number;
  emptyStepFrom?: number;
}) {
  const [value, setValue] = useState(initial);
  return (
    <NumberStepper
      aria-label="Quantity"
      type="number"
      step={step}
      fineStep={fineStep}
      min={min}
      max={max}
      emptyStepFrom={emptyStepFrom}
      value={value}
      onChange={event => setValue(event.target.value)}
      onStep={next => setValue(next === null ? '' : String(next))}
    />
  );
}

describe('NumberStepper', () => {
  it('steps with buttons and arrow keys and respects min and max at the bounds', () => {
    render(<SteppedHarness initial="1" min={1} max={3} />);
    const input = screen.getByRole('spinbutton', { name: 'Quantity' });
    const increase = screen.getByRole('button', { name: 'Increase Quantity' });
    const decrease = screen.getByRole('button', { name: 'Decrease Quantity' });

    fireEvent.click(increase);
    expect(input).toHaveValue(2);
    fireEvent.click(increase);
    expect(input).toHaveValue(3);
    fireEvent.click(increase);
    expect(input).toHaveValue(3);

    fireEvent.click(decrease);
    expect(input).toHaveValue(2);
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input).toHaveValue(3);
    fireEvent.keyDown(input, { key: 'ArrowUp', ctrlKey: true });
    expect(input).toHaveValue(3);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input).toHaveValue(2);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input).toHaveValue(1);
    fireEvent.keyDown(input, { key: 'ArrowDown', ctrlKey: true });
    expect(input).toHaveValue(1);
  });

  it('keeps increment and decrement controls individually accessible as buttons', () => {
    render(<NumberStepper type="number" step={1} value={2} onChange={() => {}} onStep={() => {}} />);
    expect(screen.getByRole('button', { name: 'Increase Value' })).toHaveAttribute('type', 'button');
    expect(screen.getByRole('button', { name: 'Decrease Value' })).toHaveAttribute('type', 'button');
  });

  it('keeps blank values blank without emptyStepFrom and initializes on up when emptyStepFrom is given', () => {
    const { unmount } = render(<SteppedHarness initial="" step={0.01} min={0} />);
    const blankInput = screen.getByRole('spinbutton', { name: 'Quantity' });
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Quantity' }));
    expect(blankInput).toHaveValue(null);
    fireEvent.click(screen.getByRole('button', { name: 'Increase Quantity' }));
    expect(blankInput).toHaveValue(null);
    fireEvent.keyDown(blankInput, { key: 'ArrowUp' });
    expect(blankInput).toHaveValue(null);
    unmount();

    render(<SteppedHarness initial="" step={0.5} min={0} emptyStepFrom={1} />);
    const initInput = screen.getByRole('spinbutton', { name: 'Quantity' });
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Quantity' }));
    expect(initInput).toHaveValue(null);
    fireEvent.keyDown(initInput, { key: 'ArrowDown' });
    expect(initInput).toHaveValue(null);
    fireEvent.click(screen.getByRole('button', { name: 'Increase Quantity' }));
    expect(initInput).toHaveValue(1);
    fireEvent.click(screen.getByRole('button', { name: 'Increase Quantity' }));
    expect(initInput).toHaveValue(1.5);
    fireEvent.keyDown(initInput, { key: 'ArrowDown' });
    expect(initInput).toHaveValue(1);
  });

  it('avoids floating-point drift over 100 clicks of 0.01 from 0', () => {
    render(<SteppedHarness initial="0" step={0.01} min={0} />);
    const input = screen.getByRole('spinbutton', { name: 'Quantity' });
    const increase = screen.getByRole('button', { name: 'Increase Quantity' });

    for (let index = 0; index < 100; index += 1) {
      fireEvent.click(increase);
    }

    expect(input).toHaveValue(1);
    expect((input as HTMLInputElement).value).toBe('1');
  });

  it('emits absolute values on drag with 8px thresholds, bound reversal, cancel, and tap-adds-no-steps', () => {
    render(<SteppedHarness initial="2" step={1} min={0} />);
    const input = screen.getByRole('spinbutton', { name: 'Quantity' });
    const grip = screen.getByRole('button', { name: 'Drag to adjust Quantity' });

    fireEvent.pointerDown(grip, { pointerId: 3, button: 0, clientY: 100 });
    fireEvent.pointerMove(grip, { pointerId: 3, clientY: 82 });
    expect(input).toHaveValue(4);
    fireEvent.pointerMove(grip, { pointerId: 3, clientY: 90 });
    expect(input).toHaveValue(3);
    fireEvent.pointerMove(grip, { pointerId: 3, clientY: 140 });
    expect(input).toHaveValue(0);
    fireEvent.pointerMove(grip, { pointerId: 3, clientY: 132 });
    expect(input).toHaveValue(1);
    fireEvent.pointerCancel(grip, { pointerId: 3 });

    fireEvent.pointerDown(grip, { pointerId: 4, button: 0, clientY: 50 });
    fireEvent.pointerUp(grip, { pointerId: 4, clientY: 50 });
    expect(input).toHaveValue(1);
  });

  it('holds drag value across rapid moves without React re-renders', () => {
    const onStep = vi.fn();
    render(
      <NumberStepper
        aria-label="Price"
        type="number"
        step={0.01}
        min={0}
        value="1.00"
        onChange={() => {}}
        onStep={onStep}
      />,
    );
    const grip = screen.getByRole('button', { name: 'Drag to adjust Price' });

    fireEvent.pointerDown(grip, { pointerId: 7, button: 0, clientY: 100 });
    fireEvent.pointerMove(grip, { pointerId: 7, clientY: 92 });
    fireEvent.pointerMove(grip, { pointerId: 7, clientY: 84 });
    fireEvent.pointerMove(grip, { pointerId: 7, clientY: 76 });
    fireEvent.pointerMove(grip, { pointerId: 7, clientY: 84 });
    fireEvent.pointerUp(grip, { pointerId: 7, clientY: 84 });

    expect(onStep.mock.calls).toEqual([[1.01], [1.02], [1.03], [1.02]]);
  });

  it('supports legacy mode without step by emitting step deltas on buttons, keys, and drag', () => {
    const onStep = vi.fn();
    render(
      <NumberStepper
        aria-label="Length"
        value="24.000"
        onChange={() => {}}
        onStep={onStep}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Length' });
    const grip = screen.getByRole('button', { name: 'Drag to adjust Length' });

    fireEvent.click(screen.getByRole('button', { name: 'Increase Length' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Length' }));
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.pointerDown(grip, { pointerId: 9, button: 0, clientY: 100 });
    fireEvent.pointerMove(grip, { pointerId: 9, clientY: 84 });
    fireEvent.pointerMove(grip, { pointerId: 9, clientY: 92 });
    fireEvent.pointerUp(grip, { pointerId: 9, clientY: 92 });

    expect(onStep.mock.calls).toEqual([[1], [-1], [1], [-1], [2], [-1]]);
  });

  it('keeps typed decimal values and forwards min, max, and step without leaking emptyStepFrom', () => {
    function Decimal() {
      const [value, setValue] = useState('1.25');
      return (
        <NumberStepper
          aria-label="Tax rate"
          step={0.01}
          min={0}
          max={100}
          emptyStepFrom={0}
          value={value}
          onChange={event => setValue(event.target.value)}
          onStep={next => setValue(next === null ? '' : String(next))}
        />
      );
    }
    render(<Decimal />);
    const input = screen.getByRole('textbox', { name: 'Tax rate' });
    expect(input).toHaveAttribute('min', '0');
    expect(input).toHaveAttribute('max', '100');
    expect(input).toHaveAttribute('step', '0.01');
    expect(input).not.toHaveAttribute('emptyStepFrom');
    expect(input).not.toHaveAttribute('emptystepfrom');

    fireEvent.change(input, { target: { value: '1.5' } });
    expect(input).toHaveValue('1.5');
  });
});

describe('step modifiers', () => {
  it.each([
    ['shiftKey', 5],
    ['altKey', 0.05],
    ['ctrlKey', 0.05],
    ['metaKey', 0.05],
  ] as const)('uses %s for both directions across keys, clicks and drag', (key, amount) => {
    render(<SteppedHarness initial="23.938" step={0.5} />);
    const input = screen.getByRole('spinbutton');
    const modifier = { [key]: true };
    const raised = Number((23.938 + amount).toFixed(3));
    fireEvent.keyDown(input, { key: 'ArrowUp', ...modifier });
    expect(input).toHaveValue(raised);
    fireEvent.keyDown(input, { key: 'ArrowDown', ...modifier });
    expect(input).toHaveValue(23.938);
    fireEvent.click(screen.getByRole('button', { name: 'Increase Quantity' }), modifier);
    expect(input).toHaveValue(raised);
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Quantity' }), modifier);
    expect(input).toHaveValue(23.938);

    const grip = screen.getByRole('button', { name: 'Drag to adjust Quantity' });
    const pointer = { pointerId: 1, ...modifier };
    fireEvent.pointerDown(grip, { ...pointer, button: 0, clientY: 100 });
    fireEvent.pointerMove(grip, { ...pointer, clientY: 92 });
    expect(input).toHaveValue(raised);
    fireEvent.pointerMove(grip, { ...pointer, clientY: 100 });
    expect(input).toHaveValue(23.938);
  });

  it('restarts the threshold on a mode change and keeps the held value', () => {
    const onStep = vi.fn();
    render(<NumberStepper step={0.5} value={2} onChange={() => {}} onStep={onStep} />);
    const grip = screen.getByRole('button', { name: 'Drag to adjust Value' });
    fireEvent.pointerDown(grip, { pointerId: 1, button: 0, clientY: 100 });
    fireEvent.pointerMove(grip, { pointerId: 1, clientY: 81 });
    fireEvent.pointerMove(grip, { pointerId: 1, clientY: 74, shiftKey: true });
    fireEvent.pointerMove(grip, { pointerId: 1, clientY: 67, shiftKey: true });
    fireEvent.pointerMove(grip, { pointerId: 1, clientY: 66, shiftKey: true });
    fireEvent.pointerMove(grip, { pointerId: 1, clientY: 65, altKey: true });
    fireEvent.pointerMove(grip, { pointerId: 1, clientY: 73, altKey: true });
    expect(onStep.mock.calls).toEqual([[3], [8], [7.95]]);
  });

  it('initializes blank only once, pages by ten and clamps modified steps', () => {
    render(<SteppedHarness initial="" step={0.01} fineStep={0.01} emptyStepFrom={0} max={0.15} />);
    const input = screen.getByRole('spinbutton');
    const press = (key: string) => fireEvent.keyDown(input, { key, shiftKey: true });
    press('ArrowDown');
    expect(input).toHaveValue(null);
    press('ArrowUp');
    expect(input).toHaveValue(0);
    fireEvent.keyDown(input, { key: 'ArrowUp', altKey: true });
    expect(input).toHaveValue(0.01);
    press('PageUp');
    expect(input).toHaveValue(0.11);
    press('ArrowUp');
    expect(input).toHaveValue(0.15);
    fireEvent.keyDown(input, { key: 'PageDown' });
    expect(input).toHaveValue(0.05);
    press('ArrowDown');
    expect(input).toHaveValue(0);
  });

  it.each([[1, 1], [0.125, 0.01]])('respects field precision for step %s', (step, fineStep) => {
    render(<SteppedHarness step={step} fineStep={fineStep} />);
    fireEvent.keyDown(screen.getByRole('spinbutton'), { key: 'ArrowUp', ctrlKey: true });
    expect(screen.getByRole('spinbutton')).toHaveValue(2 + fineStep);
  });

  it.each([[25400 / 16, 0.005 * 16, 127], [1000, 0.1, 100]])(
    'keeps fine legacy steps reversible in integer micrometres for base %s', (increment, fineStep, change) => {
      let um = 608025;
      render(<NumberStepper value="23.938" fineStep={fineStep} onChange={() => {}}
        onStep={steps => { um = Math.max(1, Math.round(um + increment * steps)); }} />);
      const input = screen.getByRole('textbox');
      fireEvent.keyDown(input, { key: 'ArrowUp', altKey: true });
      expect(um).toBe(608025 + change);
      fireEvent.keyDown(input, { key: 'ArrowDown', metaKey: true });
      expect(um).toBe(608025);
    },
  );
});
