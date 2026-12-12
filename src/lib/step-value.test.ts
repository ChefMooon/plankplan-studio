import { describe, expect, it } from 'vitest';
import { stepValue } from './step-value';

describe('stepValue', () => {
  describe('invalid step guard', () => {
    it.each([0, -1, -0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
      'throws RangeError for invalid step %s',
      (invalidStep) => {
        expect(() => stepValue({ value: 1, steps: 1, step: invalidStep })).toThrow(RangeError);
      },
    );
  });

  describe('blank handling', () => {
    it.each([null, undefined, '', '   ', '\t\n', Number.NaN, Number.POSITIVE_INFINITY, 'abc', 'Infinity'])(
      'returns null when stepping %j with steps=1 and no emptyStepFrom',
      (blank) => {
        expect(stepValue({ value: blank, steps: 1, step: 1 })).toBeNull();
      },
    );

    it.each([null, undefined, '', '   ', Number.NaN, 'abc'])(
      'returns null when stepping down or zero on blank %j even with emptyStepFrom',
      (blank) => {
        expect(stepValue({ value: blank, steps: -1, step: 1, emptyStepFrom: 5 })).toBeNull();
        expect(stepValue({ value: blank, steps: 0, step: 1, emptyStepFrom: 5 })).toBeNull();
      },
    );

    it('initializes from emptyStepFrom on upward step without multiplying steps', () => {
      expect(stepValue({ value: '', steps: 1, step: 0.5, emptyStepFrom: 1 })).toBe(1);
      expect(stepValue({ value: null, steps: 5, step: 2, emptyStepFrom: 0 })).toBe(0);
      expect(stepValue({ value: '  ', steps: 3, step: 1, emptyStepFrom: 10 })).toBe(10);
    });

    it('clamps emptyStepFrom to min and max bounds', () => {
      expect(stepValue({ value: '', steps: 1, step: 1, min: 5, emptyStepFrom: 0 })).toBe(5);
      expect(stepValue({ value: '', steps: 1, step: 1, max: 3, emptyStepFrom: 10 })).toBe(3);
      expect(stepValue({ value: '', steps: 1, step: 1, min: 2, max: 8, emptyStepFrom: 5 })).toBe(5);
    });
  });

  describe('bounds and clamping', () => {
    it('clamps at min and max edges', () => {
      expect(stepValue({ value: 0, steps: -1, step: 1, min: 0 })).toBe(0);
      expect(stepValue({ value: 10, steps: 1, step: 1, max: 10 })).toBe(10);
      expect(stepValue({ value: 0.5, steps: -1, step: 1, min: 0 })).toBe(0);
      expect(stepValue({ value: 9.5, steps: 1, step: 1, max: 10 })).toBe(10);
    });

    it('clamps multi-step overshoot', () => {
      expect(stepValue({ value: 2, steps: 10, step: 1, min: 0, max: 5 })).toBe(5);
      expect(stepValue({ value: 3, steps: -10, step: 1, min: 0, max: 5 })).toBe(0);
    });

    it('clamps values that are already out of range on the next step', () => {
      expect(stepValue({ value: -5, steps: 1, step: 1, min: 0, max: 10 })).toBe(0);
      expect(stepValue({ value: -5, steps: -1, step: 1, min: 0, max: 10 })).toBe(0);
      expect(stepValue({ value: 20, steps: -1, step: 1, min: 0, max: 10 })).toBe(10);
      expect(stepValue({ value: 20, steps: 1, step: 1, min: 0, max: 10 })).toBe(10);
    });

    it('ignores non-finite bounds', () => {
      expect(
        stepValue({
          value: 5,
          steps: 1,
          step: 1,
          min: Number.NEGATIVE_INFINITY,
          max: Number.POSITIVE_INFINITY,
        }),
      ).toBe(6);
    });
  });

  describe('decimal precision and scaled-integer arithmetic', () => {
    it('adds 0.1 and 0.2 cleanly without binary float error', () => {
      expect(stepValue({ value: 0.1, steps: 1, step: 0.2 })).toBe(0.3);
      expect(stepValue({ value: '0.1', steps: 2, step: 0.1 })).toBe(0.3);
    });

    it('handles fractional steps like 0.125 and integer steps', () => {
      expect(stepValue({ value: 0, steps: 3, step: 0.125 })).toBe(0.375);
      expect(stepValue({ value: '0.375', steps: -1, step: 0.125 })).toBe(0.25);
      expect(stepValue({ value: 4, steps: 3, step: 2 })).toBe(10);
    });

    it('preserves off-grid values without snapping', () => {
      expect(stepValue({ value: 1.03, steps: 1, step: 0.1 })).toBe(1.13);
      expect(stepValue({ value: 1.03, steps: -2, step: 0.1 })).toBe(0.83);
    });

    it('does not drift when stepping 0.01 1000 and 10000 times', () => {
      let current: number | null = 0;
      for (let i = 0; i < 1000; i += 1) {
        current = stepValue({ value: current, steps: 1, step: 0.01 });
      }
      expect(current).toBe(10);

      for (let i = 1000; i < 10000; i += 1) {
        current = stepValue({ value: current, steps: 1, step: 0.01 });
      }
      expect(current).toBe(100);
      expect(stepValue({ value: 0, steps: 1000, step: 0.01 })).toBe(10);
      expect(stepValue({ value: 0, steps: 10000, step: 0.01 })).toBe(100);
    });

    it('handles exponent notation accurately', () => {
      expect(stepValue({ value: 1e-7, steps: 1, step: 1e-7 })).toBe(2e-7);
      expect(stepValue({ value: 0, steps: 3, step: 1.25e-2 })).toBe(0.0375);
      expect(stepValue({ value: 1.5e2, steps: 1, step: 5 })).toBe(155);
    });

    it('normalizes -0 to +0', () => {
      const fromNegativeZero = stepValue({ value: -0, steps: 0, step: 1 });
      expect(Object.is(fromNegativeZero, 0)).toBe(true);

      const steppedToZero = stepValue({ value: 0.1, steps: -1, step: 0.1 });
      expect(Object.is(steppedToZero, 0)).toBe(true);

      const clampedToZero = stepValue({ value: -1, steps: -1, step: 1, min: -0 });
      expect(Object.is(clampedToZero, 0)).toBe(true);
    });
  });

  describe('negative steps and string parsing', () => {
    it('supports single and multi-step negative stepping', () => {
      expect(stepValue({ value: 5, steps: -1, step: 1 })).toBe(4);
      expect(stepValue({ value: 5, steps: -4, step: 0.25 })).toBe(4);
      expect(stepValue({ value: 0.25, steps: -2, step: 0.25 })).toBe(-0.25);
    });

    it('parses numeric strings including whitespace and signs', () => {
      expect(stepValue({ value: ' 12.5 ', steps: 1, step: 0.5 })).toBe(13);
      expect(stepValue({ value: '-1.5', steps: -2, step: 0.5 })).toBe(-2.5);
    });
  });
});

it('adds fine tax increments off grid without rounding to the base step', () => {
  expect(stepValue({ value: '7.1255', step: 0.001, steps: 3 })).toBe(7.1285);
});
