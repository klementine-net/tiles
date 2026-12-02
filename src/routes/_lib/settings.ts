import { goto } from '$app/navigation';
import { page } from '$app/state';

/**
 * Settings is a dialog over the page, not a page of its own: its sections, and how it opens and
 * closes. The open section lives in `page.state` (shallow routing), so Back closes it as it
 * closes any sheet, and the page behind keeps its place.
 */
export const SETTINGS_SECTIONS = [
	'general',
	'shortcuts',
	'members',
	'agents',
	'connections'
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/** Opens Settings on a section (General when none is named), or switches to it when open. */
export function openSettings(section: SettingsSection = 'general') {
	const open = page.state.settings !== undefined;
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- shallow: the URL stays the page's own
	void goto('', { state: { ...page.state, settings: section }, shallow: true, replace: open });
}

/** Closes Settings: back to the entry it was opened from. */
export function closeSettings() {
	if (page.state.settings !== undefined) history.back();
}

const REOPEN = 'tiles.settings.reopen';

/** Reloads the page and opens Settings on `section` again once it is back (a new language). */
export function reloadInto(section: SettingsSection, reload: () => void) {
	try {
		sessionStorage.setItem(REOPEN, section);
	} catch {
		// No storage (a private window): the reload still happens, Settings stays closed.
	}
	reload();
}

/** The section a reload asked to open again, once; null when none did. */
export function takeReopen(): SettingsSection | null {
	try {
		const section = sessionStorage.getItem(REOPEN);
		sessionStorage.removeItem(REOPEN);
		return SETTINGS_SECTIONS.find((s) => s === section) ?? null;
	} catch {
		return null;
	}
}
