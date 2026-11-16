import logoUrl from './stock-mix-v02.svg';

/**
 * URL of the current Stock Mix brand mark.
 *
 * Consumers import this instead of a versioned file path, so shipping a new
 * version means changing one import here. Compare with `../../public/brand/`,
 * whose PNG exports are generated from the same source by
 * `scripts/generate-brand-pngs.mjs`.
 */
export const brandLogoSrc: string = logoUrl;
