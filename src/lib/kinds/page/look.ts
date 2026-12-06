/* How the app looks right now, for a page's frame, which has none of the app's styles. Browser only. */

/** Whether the app is shown dark: as it was chosen, else as the system is. */
export const isDark = () =>
	(document.documentElement.dataset.theme ??
		(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';

/** Calls `changed` whenever that turns, until the answer is called. */
export function onLook(changed: () => void): () => void {
	const watcher = new MutationObserver(changed);
	watcher.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
	const media = matchMedia('(prefers-color-scheme: dark)');
	media.addEventListener('change', changed);
	return () => {
		watcher.disconnect();
		media.removeEventListener('change', changed);
	};
}

/**
 * Calls `left` when the page in a frame tried to open another address: the browser refuses it
 * (the frame policy of the page around it) and says so to that page. The frame is then on the
 * browser's error page. There is one frame on a screen, so the refusal is its.
 */
export function onLeave(left: () => void): () => void {
	const refused = (event: SecurityPolicyViolationEvent) => {
		if (event.effectiveDirective === 'frame-src') left();
	};
	document.addEventListener('securitypolicyviolation', refused);
	return () => document.removeEventListener('securitypolicyviolation', refused);
}
