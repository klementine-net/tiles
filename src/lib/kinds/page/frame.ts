import { BRIDGE } from './bridge.ts';
import { CLIENT_SCRIPT } from './client.ts';

/*
 * The document a page runs in, and what it can and cannot reach.
 *
 * A page's HTML is untrusted script: an agent wrote it, and it runs in every member's browser.
 * Three things stand between it and everything else; the first two are decided here:
 *
 * 1. The sandbox (`FRAME_SANDBOX` on the iframe, never with allow-same-origin): the frame has
 *    an origin of its own that is nobody's. No cookies, no storage, no way into the page around
 *    it, no pop-ups, no navigating the window.
 * 2. The policy (`FRAME_CSP`, the first element of the frame's document, so it holds for
 *    everything after it): no script, style, font, picture or media from an address; no fetch,
 *    no socket, no form that submits somewhere. What a page shows it brings along inline
 *    (pictures as data: URLs). A second policy in the page's own HTML can only narrow this one.
 * 3. The app's own pages forbid a frame in them to load an address (`frame-src 'none'`,
 *    src/hooks.server.ts): a link, a refresh or `location = …` inside the frame ends on the
 *    browser's error page instead of loading another site.
 *
 * What was observed in headless Chrome 154 on 2026-11-25 (the probes are described in
 * docs/pages.md):
 * - Holds: the page's script cannot reach the app around it, its cookies or its storage. No
 *   HTTP request it tries arrives anywhere (fetch, a picture, a beacon, a navigation): a second
 *   server that records every request saw none. What the bridge is sent is checked first.
 * - Does not hold: the browser still looks a host up and starts to connect to it, before it
 *   refuses the load, for a link that is followed, a nested frame with an address, a
 *   `<link rel="prerender">`, and a WebRTC connection (STUN). So a page's script can make a
 *   viewer's browser show its address and the time to a host the page names, and can carry a
 *   little of what the page itself holds in the host names it asks for. It cannot read
 *   anything but its own items and the viewer's display name. No policy this browser knows
 *   closes these, and nothing inside the frame can, as long as the frame runs script.
 * - Not measured: `location = …` by itself, Firefox, Safari.
 *
 * Whether a team's agents may write pages before that is closed is a product decision
 * that is not made yet; nothing here pretends it is settled.
 */

/** The frame's Content-Security-Policy, as the content of its meta tag. */
export const FRAME_CSP =
	"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'";

/** The iframe's `sandbox`: scripts, and forms so a submit event reaches the page's own code. */
export const FRAME_SANDBOX = 'allow-scripts allow-forms';

const LANG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/**
 * Text for inside our own `<style>` or `<script>`: nothing in it can end the element. „</“ is
 * written `<\/` and „<!--“ `<\!--`, which read the same inside a CSS or JavaScript string and
 * mean nothing to the HTML parser.
 */
const inert = (text: string) => text.replaceAll('</', '<\\/').replaceAll('<!--', '<\\!--');

/**
 * The document a page runs in (the iframe's `srcdoc`): the policy first, then the host's
 * stylesheet and the script that defines `window.tile` (client.ts), then the page's HTML as it
 * is. The HTML needs no escaping: it is the untrusted part, held by the sandbox and the policy
 * (above: what they hold and what they do not). A page that is a whole document of its own still works; the
 * parser folds its `<html>`, `<head>` and `<body>` into these.
 */
export function frameDocument(
	html: string,
	o: { styles: string; lang: string; dark: boolean }
): string {
	const lang = LANG.test(o.lang) ? o.lang : 'en';
	return (
		'<!doctype html>' +
		`<html lang="${lang}" data-theme="${o.dark ? 'dark' : 'light'}">` +
		'<head>' +
		`<meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}">` +
		'<meta charset="utf-8">' +
		'<meta name="viewport" content="width=device-width, initial-scale=1">' +
		`<style>${inert(o.styles)}</style>` +
		`<script>${inert(CLIENT_SCRIPT)}</script>` +
		'</head>' +
		`<body>${html}</body>` +
		'</html>'
	);
}

/** True for the frame's hello: it is listening, and the host answers with `init`. */
export function isHello(message: unknown): boolean {
	const m = message as { bridge?: unknown; hello?: unknown } | null;
	return typeof m === 'object' && m !== null && m.bridge === BRIDGE && m.hello === true;
}
