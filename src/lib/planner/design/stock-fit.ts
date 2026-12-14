/**
 * Checks whether a rectangular panel fits within a sheet stock option after
 * deducting edge trim from all four sides (`2 * trimUm` per axis).
 */
export function sheetFits({
  stockLengthUm,
  stockWidthUm,
  trimUm,
  lengthUm,
  widthUm,
  grainLocked,
}: {
  stockLengthUm: number;
  stockWidthUm: number;
  trimUm: number;
  lengthUm: number;
  widthUm: number;
  grainLocked: boolean;
}): boolean {
  if (
    !Number.isFinite(stockLengthUm) ||
    !Number.isFinite(stockWidthUm) ||
    !Number.isFinite(trimUm) ||
    !Number.isFinite(lengthUm) ||
    !Number.isFinite(widthUm) ||
    trimUm < 0 ||
    lengthUm < 0 ||
    widthUm < 0
  ) {
    return false;
  }
  const effL = stockLengthUm - 2 * trimUm;
  const effW = stockWidthUm - 2 * trimUm;
  if (effL <= 0 || effW <= 0) return false;
  const direct = effL >= lengthUm && effW >= widthUm;
  const turned = !grainLocked && effL >= widthUm && effW >= lengthUm;
  return direct || turned;
}
