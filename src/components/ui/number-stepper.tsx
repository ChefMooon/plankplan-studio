import { useRef, type ChangeEvent, type InputHTMLAttributes, type PointerEvent } from 'react';
import { parseNumericValue, stepValue } from '@/lib/step-value';

type NumberStepperBaseProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'step' | 'min' | 'max'> & {
  /** Display units in stepped mode, base-step multiples in legacy mode. */
  fineStep?: number;
  value: string | number;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
};

export type NumberStepperSteppedProps = NumberStepperBaseProps & {
  step: number;
  min?: number;
  max?: number;
  emptyStepFrom?: number;
  onStep: (next: number | null) => void;
};

export type NumberStepperLegacyProps = NumberStepperBaseProps & {
  step?: never;
  emptyStepFrom?: never;
  min?: string | number;
  max?: string | number;
  onStep: (steps: number) => void;
};

export type NumberStepperProps = NumberStepperSteppedProps | NumberStepperLegacyProps;

type Modifiers = Pick<PointerEvent, 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'>;

function adjustment(event: Modifiers) {
  if (event.altKey || event.ctrlKey || event.metaKey) return 'fine';
  return event.shiftKey ? 'large' : 'normal';
}

type Adjustment = ReturnType<typeof adjustment>;

export function NumberStepper(props: NumberStepperProps) {
  const drag = useRef<{
    id: number;
    y: number;
    steps: number;
    held: number | null;
    mode: Adjustment;
  } | null>(null);

  const emit = (delta: number, mode: Adjustment, current?: NonNullable<typeof drag.current>) => {
    const steps = mode === 'large' ? delta * 10 : delta;
    if (props.step === undefined) {
      props.onStep(mode === 'fine' ? steps * (props.fineStep ?? 0.1) : steps);
      return;
    }
    const next = stepValue({
      value: current ? current.held : props.value,
      steps,
      step: mode === 'fine' ? props.fineStep ?? props.step / 10 : props.step,
      min: props.min,
      max: props.max,
      emptyStepFrom: props.emptyStepFrom,
    });
    if (current) {
      if (next === current.held) return;
      current.held = next;
    }
    props.onStep(next);
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId, y: event.clientY, steps: 0,
      held: parseNumericValue(props.value), mode: adjustment(event),
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const mode = adjustment(event);
    if (current.mode !== mode) {
      current.mode = mode;
      current.y = event.clientY;
      current.steps = 0;
      return;
    }
    const steps = Math.trunc((current.y - event.clientY) / 8);
    const delta = steps - current.steps;
    if (!delta) return;
    current.steps = steps;
    emit(delta, mode, current);
  };

  const finish = (event: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.id === event.pointerId) drag.current = null;
  };

  const inputProps: InputHTMLAttributes<HTMLInputElement> & {
    onStep?: unknown;
    emptyStepFrom?: number;
    fineStep?: number;
  } = { ...props };
  delete inputProps.onStep;
  delete inputProps.emptyStepFrom;
  delete inputProps.fineStep;
  const label = props['aria-label'] ?? 'Value';
  return <div className="number-stepper">
    <input {...inputProps} onKeyDown={event => {
      props.onKeyDown?.(event);
      if (event.defaultPrevented) return;
      const { key } = event;
      const page = key === 'PageUp' || key === 'PageDown';
      if (!page && key !== 'ArrowUp' && key !== 'ArrowDown') return;
      event.preventDefault();
      emit(key === 'ArrowUp' || key === 'PageUp' ? 1 : -1, page ? 'large' : adjustment(event));
    }}/>
    <span className="number-stepper-controls">
      <span className="number-stepper-arrows">
        <button type="button" aria-label={`Increase ${label}`} onPointerDown={event => event.preventDefault()} onClick={event => emit(1, adjustment(event))}>▲</button>
        <button type="button" aria-label={`Decrease ${label}`} onPointerDown={event => event.preventDefault()} onClick={event => emit(-1, adjustment(event))}>▼</button>
      </span>
      <button type="button" className="number-stepper-grip" aria-label={`Drag to adjust ${label}`}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={finish}
        onPointerCancel={finish} onLostPointerCapture={finish}>⠿</button>
    </span>
  </div>;
}
