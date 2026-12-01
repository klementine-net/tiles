import regular from '@fontsource/instrument-sans/files/instrument-sans-latin-400-normal.woff2?inline';
import semibold from '@fontsource/instrument-sans/files/instrument-sans-latin-600-normal.woff2?inline';

/*
 * The app's face in two weights as data: URLs, for the two places where a face cannot be
 * fetched from an address: a page tile's frame (nothing loads inside it) and a deck laid out
 * for paper (a face that is fetched was found missing in the browser's print layout). Loaded
 * only with the kinds that need it.
 */
export const INLINE_FONTS = { regular, semibold };

/** The two faces as @font-face rules under a family name of the caller's. */
export const inlineFaces = (family: string) =>
	`@font-face { font-family: '${family}'; font-style: normal; font-weight: 400; font-display: block; src: url(${regular}) format('woff2'); }` +
	`@font-face { font-family: '${family}'; font-style: normal; font-weight: 600; font-display: block; src: url(${semibold}) format('woff2'); }`;
