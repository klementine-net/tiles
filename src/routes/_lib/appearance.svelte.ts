import { applyTheme, readTheme, type Theme } from '#lib/shell/appearance.js';

/**
 * The appearance on this device, shared by the rail's key (flips light and dark) and Settings ›
 * General (System, Light, Dark), so both always show the same. `load` once in the browser.
 */
class Appearance {
	theme = $state<Theme>('system');
	/** Whether the system asks for dark (followed while `theme` is `system`). */
	systemDark = $state(false);

	get dark() {
		return this.theme === 'dark' || (this.theme === 'system' && this.systemDark);
	}

	load() {
		this.theme = readTheme();
		const scheme = matchMedia('(prefers-color-scheme: dark)');
		this.systemDark = scheme.matches;
		scheme.addEventListener('change', (e) => (this.systemDark = e.matches));
	}

	set(theme: Theme) {
		this.theme = theme;
		applyTheme(theme);
	}

	/** Follows what another page of the app on this device has just chosen. */
	sync() {
		this.set(readTheme());
	}
}

export const appearance = new Appearance();
