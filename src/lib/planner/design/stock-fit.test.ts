import { describe, expect, it } from 'vitest';
import { sheetFits } from './stock-fit';

type SheetFitCase = {
  name: string;
  input: Parameters<typeof sheetFits>[0];
  expected: boolean;
};

describe('sheetFits', () => {
  const cases: SheetFitCase[] = [
    {
      name: 'fails when 995x500 panel exceeds 1000x500 stock after 5mm trim on all four sides (grain locked)',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 500_000,
        trimUm: 5_000,
        lengthUm: 995_000,
        widthUm: 500_000,
        grainLocked: true,
      },
      expected: false,
    },
    {
      name: 'fails when 995x500 panel exceeds 1000x500 stock after 5mm trim on all four sides (grain unlocked)',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 500_000,
        trimUm: 5_000,
        lengthUm: 995_000,
        widthUm: 500_000,
        grainLocked: false,
      },
      expected: false,
    },
    {
      name: 'fits exactly at 990x490 on 1000x500 stock with 5mm trim',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 500_000,
        trimUm: 5_000,
        lengthUm: 990_000,
        widthUm: 490_000,
        grainLocked: true,
      },
      expected: true,
    },
    {
      name: 'fails when length exceeds effective stock by 1 um (990.001x490)',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 500_000,
        trimUm: 5_000,
        lengthUm: 990_001,
        widthUm: 490_000,
        grainLocked: false,
      },
      expected: false,
    },
    {
      name: 'fails when width exceeds effective stock by 1 um (990x490.001)',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 500_000,
        trimUm: 5_000,
        lengthUm: 990_000,
        widthUm: 490_001,
        grainLocked: false,
      },
      expected: false,
    },
    {
      name: 'fits rotated 490x990 panel on 1000x500 stock with 5mm trim when grain is unlocked',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 500_000,
        trimUm: 5_000,
        lengthUm: 490_000,
        widthUm: 990_000,
        grainLocked: false,
      },
      expected: true,
    },
    {
      name: 'fails rotated 490x990 panel on 1000x500 stock with 5mm trim when grain is locked',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 500_000,
        trimUm: 5_000,
        lengthUm: 490_000,
        widthUm: 990_000,
        grainLocked: true,
      },
      expected: false,
    },
    {
      name: 'fails when effective stock width is zero (stockWidthUm === 2 * trimUm)',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 10_000,
        trimUm: 5_000,
        lengthUm: 100_000,
        widthUm: 0,
        grainLocked: false,
      },
      expected: false,
    },
    {
      name: 'fails when effective stock length is negative (stockLengthUm < 2 * trimUm)',
      input: {
        stockLengthUm: 8_000,
        stockWidthUm: 500_000,
        trimUm: 5_000,
        lengthUm: 1,
        widthUm: 1,
        grainLocked: false,
      },
      expected: false,
    },
    {
      name: 'fails when effective stock width is negative even for 0x0 panel',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 8_000,
        trimUm: 5_000,
        lengthUm: 0,
        widthUm: 0,
        grainLocked: false,
      },
      expected: false,
    },
    {
      name: 'fits exactly when trim is zero',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 500_000,
        trimUm: 0,
        lengthUm: 1_000_000,
        widthUm: 500_000,
        grainLocked: true,
      },
      expected: true,
    },
    {
      name: 'fails on non-finite or negative dimension inputs',
      input: {
        stockLengthUm: Number.NaN,
        stockWidthUm: 500_000,
        trimUm: 5_000,
        lengthUm: 100_000,
        widthUm: 100_000,
        grainLocked: false,
      },
      expected: false,
    },
    {
      name: 'fails when trim is negative',
      input: {
        stockLengthUm: 1_000_000,
        stockWidthUm: 500_000,
        trimUm: -1,
        lengthUm: 100_000,
        widthUm: 100_000,
        grainLocked: false,
      },
      expected: false,
    },
  ];

  it.each(cases)('$name', ({ input, expected }) => {
    expect(sheetFits(input)).toBe(expected);
  });
});
