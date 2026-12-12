/** Options for stepping a numeric field value cleanly without floating-point drift. */
export interface StepValueOptions {
  value: number | string | null | undefined;
  steps: number;
  step: number;
  min?: number;
  max?: number;
  emptyStepFrom?: number;
}

export function parseNumericValue(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return null;
  }
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function countDecimalPlaces(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return 0;
  }
  const str = String(value);
  const expIndex = str.search(/[eE]/);
  const mantissa = expIndex === -1 ? str : str.slice(0, expIndex);
  const exponent = expIndex === -1 ? 0 : Number(str.slice(expIndex + 1));
  const dotIndex = mantissa.indexOf('.');
  const fractionalDigits = dotIndex === -1 ? 0 : mantissa.length - dotIndex - 1;
  return Math.max(0, fractionalDigits - exponent);
}

function clampToBounds(
  value: number,
  min: number | undefined,
  max: number | undefined,
): number {
  let clamped = value;
  if (min !== undefined && Number.isFinite(min) && clamped < min) {
    clamped = min;
  }
  if (max !== undefined && Number.isFinite(max) && clamped > max) {
    clamped = max;
  }
  return clamped === 0 ? 0 : clamped;
}

/**
 * Step a numeric or string value by `steps * step` using scaled-integer arithmetic.
 * Returns `null` when `value` is blank and cannot be initialized from `emptyStepFrom`.
 */
export function stepValue({
  value,
  steps,
  step,
  min,
  max,
  emptyStepFrom,
}: StepValueOptions): number | null {
  if (!Number.isFinite(step) || step <= 0) {
    throw new RangeError(`step must be a finite positive number, received ${String(step)}`);
  }

  const numericValue = parseNumericValue(value);
  if (numericValue === null) {
    if (steps <= 0 || emptyStepFrom === undefined || !Number.isFinite(emptyStepFrom)) {
      return null;
    }
    return clampToBounds(emptyStepFrom, min, max);
  }

  const places = Math.max(
    countDecimalPlaces(step),
    countDecimalPlaces(numericValue),
    countDecimalPlaces(min),
    countDecimalPlaces(max),
  );
  const factor = 10 ** places;

  const scaledValue = Math.round(numericValue * factor);
  const scaledStep = Math.round(step * factor);
  const scaledMin = min !== undefined && Number.isFinite(min) ? Math.round(min * factor) : undefined;
  const scaledMax = max !== undefined && Number.isFinite(max) ? Math.round(max * factor) : undefined;

  const scaledStepped = scaledValue + steps * scaledStep;
  const scaledResult = clampToBounds(scaledStepped, scaledMin, scaledMax);
  const result = scaledResult / factor;

  return result === 0 ? 0 : result;
}
