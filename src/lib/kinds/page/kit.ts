/*
 * The stylesheet every page starts with, so plain HTML looks like the rest of Tiles without the
 * page's author writing CSS: the app's type, its colours in light and dark, and the usual
 * elements (headings, text, buttons, fields, tables, code) in the app's shapes. Nothing loads
 * from an address inside a page's frame (frame.ts), so the stylesheet travels with the frame's
 * document, the colours as the app shows them right now and the font as data.
 *
 * What a page's author can use:
 *   colours   --ground (the page), --surface (a card), --recess, --strong (hover),
 *             --ink, --ink-2, --ink-3, --line (a fine line), --edge (a solid one),
 *             --accent, --accent-hover, --accent-ink, --focus, --danger, --danger-surface,
 *             --green, --green-surface, --chart-1 … --chart-4
 *   classes   .card, .row, .stack, .grow, .muted, button.primary, button.quiet
 *   elements  h1–h3, p, a, small, hr, ul, ol, button, input, select, textarea, label, table,
 *             code, pre
 */

/** A page's colour names, and the app's token each one shows (src/lib/klementine/theme.css). */
export const KIT_TOKENS = {
	ground: '--canvas-ground',
	surface: '--surface',
	recess: '--cream-recess',
	strong: '--cream-strong',
	ink: '--cream-ink',
	'ink-2': '--cream-ink2',
	'ink-3': '--cream-ink3',
	line: '--line',
	edge: '--cream-edge',
	accent: '--accent',
	'accent-hover': '--accent-hover',
	'accent-ink': '--accent-ink',
	focus: '--focus-ring',
	danger: '--danger-ink',
	'danger-surface': '--danger-surface',
	green: '--green-ink',
	'green-surface': '--green-surface',
	'chart-1': '--chart-1',
	'chart-2': '--chart-2',
	'chart-3': '--chart-3',
	'chart-4': '--chart-4'
} as const;

export type KitTokens = Record<keyof typeof KIT_TOKENS, string>;

/**
 * The colours as the app shows them right now, each worked out to a plain colour: the theme
 * writes them as light and dark pairs and re-bases some under high contrast, and a page gets
 * the one that is on screen. Browser only.
 */
export function readTokens(): KitTokens {
	const probe = document.createElement('span');
	probe.style.display = 'none';
	document.body.append(probe);
	const tokens = {} as KitTokens;
	for (const [name, token] of Object.entries(KIT_TOKENS)) {
		probe.style.color = `var(${token})`;
		tokens[name as keyof KitTokens] = getComputedStyle(probe).color;
	}
	probe.remove();
	return tokens;
}

/** The stylesheet, with these colours and the app's font in two weights (data: URLs). */
export function kitStyles(tokens: KitTokens, fonts: { regular: string; semibold: string }): string {
	const colours = Object.entries(tokens)
		.map(([name, value]) => `--${name}: ${value};`)
		.join(' ');
	return `
@font-face { font-family: 'Instrument Sans'; font-style: normal; font-weight: 400; font-display: block; src: url(${fonts.regular}) format('woff2'); }
@font-face { font-family: 'Instrument Sans'; font-style: normal; font-weight: 600; font-display: block; src: url(${fonts.semibold}) format('woff2'); }
:root { color-scheme: light dark; ${colours} }
html[data-theme='light'] { color-scheme: light; }
html[data-theme='dark'] { color-scheme: dark; }
*, *::before, *::after { box-sizing: border-box; }
html {
	font-family: 'Instrument Sans', ui-sans-serif, system-ui, -apple-system, sans-serif;
	font-size: 16px;
	line-height: 1.5;
	font-variant-numeric: tabular-nums;
	-webkit-font-smoothing: antialiased;
	color: var(--ink);
	background: var(--ground);
}
body { max-width: 46rem; margin: 0 auto; padding: 28px 24px 56px; }
h1, h2, h3 { font-weight: 600; text-wrap: balance; }
h1 { margin: 0 0 12px; font-size: 1.875rem; line-height: 1.2; letter-spacing: -0.04em; }
h2 { margin: 28px 0 10px; font-size: 1.375rem; line-height: 1.27; letter-spacing: -0.03em; }
h3 { margin: 20px 0 8px; font-size: 1.0625rem; line-height: 1.35; }
p, ul, ol, table, pre, blockquote { margin: 0 0 16px; }
ul, ol { padding-left: 1.25em; }
small, .muted { color: var(--ink-2); font-size: 0.8125rem; line-height: 1.4; }
a { color: inherit; text-decoration: underline; text-decoration-color: var(--edge); text-underline-offset: 3px; }
hr { margin: 24px 0; border: 0; border-top: 1px solid var(--edge); }
button, input, select, textarea { font: inherit; color: inherit; }
button {
	appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
	height: 40px; padding: 0 16px; border: 0; border-radius: 999px;
	background: var(--surface); box-shadow: 0 0 0 1px var(--line);
	font-size: 0.9375rem; font-weight: 600; white-space: nowrap; cursor: pointer;
}
button:hover { background: var(--strong); }
button.primary, button[type='submit'] { background: var(--accent); color: var(--accent-ink); box-shadow: none; }
button.primary:hover, button[type='submit']:hover { background: var(--accent-hover); }
button.quiet { background: transparent; box-shadow: none; color: var(--ink-2); }
button.quiet:hover { background: var(--strong); color: var(--ink); }
button:disabled { opacity: 0.45; cursor: default; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
input:not([type='checkbox'], [type='radio'], [type='range'], [type='color'], [type='file']), select, textarea {
	appearance: none; width: 100%; min-height: 44px; padding: 10px 14px; border: 0; border-radius: 12px;
	background: var(--recess); box-shadow: inset 0 0 0 1px var(--line);
}
textarea { min-height: 96px; resize: vertical; }
::placeholder { color: var(--ink-3); opacity: 1; }
input[type='checkbox'], input[type='radio'] { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--accent); }
label { display: block; margin: 0 0 6px; font-size: 0.8125rem; font-weight: 600; }
table { width: 100%; border-collapse: collapse; }
th { padding: 8px 12px; border-bottom: 1px solid var(--edge); color: var(--ink-2); font-size: 0.8125rem; font-weight: 600; text-align: left; }
td { padding: 10px 12px; vertical-align: top; }
code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.875em; }
code { padding: 0.1em 0.35em; border-radius: 6px; background: var(--recess); }
pre { padding: 12px 14px; border-radius: 12px; background: var(--recess); overflow: auto; }
pre code { padding: 0; background: none; }
[hidden] { display: none !important; }
.card { padding: 16px 18px; border-radius: 16px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); }
.row { display: flex; align-items: center; gap: 12px; }
.stack { display: flex; flex-direction: column; gap: 12px; }
.grow { flex: 1; min-width: 0; }
@media (max-width: 480px) { body { padding: 20px 16px 48px; } }
@media (prefers-reduced-motion: no-preference) { button { transition: background-color 140ms ease-out; } }
`;
}
