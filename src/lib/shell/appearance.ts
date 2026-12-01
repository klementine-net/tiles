/**
 * The appearance setting on this device: `system` follows the OS, `light` and `dark` force a
 * scheme through `<html data-theme>` (the theme's tokens read it). Saved in localStorage under
 * `tiles.theme`, which app.html reads before first paint, so a forced theme never flashes.
 */
export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** The localStorage key (app.html's inline script reads the same one). */
export const THEME_KEY = 'tiles.theme';

/** The value as a theme; anything else is `system`. */
export const toTheme = (value: unknown): Theme =>
	value === 'light' || value === 'dark' ? value : 'system';

/** The saved theme, or `system` when none is saved or storage is blocked. */
export function readTheme(): Theme {
	try {
		return toTheme(localStorage.getItem(THEME_KEY));
	} catch {
		return 'system';
	}
}

/** Shows the theme now and keeps it for the next visit (for this page only if storage is blocked). */
export function applyTheme(theme: Theme) {
	if (theme === 'system') delete document.documentElement.dataset.theme;
	else document.documentElement.dataset.theme = theme;
	try {
		if (theme === 'system') localStorage.removeItem(THEME_KEY);
		else localStorage.setItem(THEME_KEY, theme);
	} catch {
		// storage blocked: the choice lasts for this page only
	}
}
