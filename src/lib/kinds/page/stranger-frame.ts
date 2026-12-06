import { FRAME_CSP, FRAME_SANDBOX } from './frame.ts';

/*
 * The frame of a page a stranger shared, seen by a stranger (shared.svelte). In a tile the page's
 * document is written into the tile's own page (`srcdoc`). There it would take over the policy of
 * the page around it, which lets no script of the page's run; so here the frame has an address of
 * its own, the same for every page and without a word of any in it. What is served there waits
 * for a document from the page around it, writes it, and that is all it does.
 *
 * What holds it, besides what frame.ts says:
 * - It takes a document only from a page of this same site that has it in a frame. Opened by
 *   itself, or put into a frame elsewhere, it stays empty: nobody can show their own page under
 *   this site's address.
 * - Its policy comes with the answer, sandbox included, so it holds before any script runs and
 *   whoever put it into a frame.
 * - `Connection-Allowlist` (Chrome 152 and newer) closes what a Content-Security-Policy leaves
 *   open: WebRTC, looking a host up, connecting to it early. Firefox and Safari have neither that
 *   nor a working `webrtc` directive: there a page can still make the browser look up a host it
 *   names, and say a few words in that name (docs/sharing.md).
 */

/** Where the site that shows shared pages serves this frame. */
export const STRANGER_FRAME = '/frame';

/** The frame says it is there, to the page around it; that answers with `{ tiles: 'document', html }`. */
export const FRAME_READY = 'tiles-frame-ready';

const POLICY = [
	FRAME_CSP,
	"connect-src 'none'",
	"frame-src 'none'",
	"webrtc 'block'",
	"frame-ancestors 'self'",
	`sandbox ${FRAME_SANDBOX}`
].join('; ');

/** What a device offers a page (Permissions-Policy): nothing to this one. */
const DEVICE = [
	...['camera', 'microphone', 'geolocation', 'display-capture', 'payment', 'usb', 'serial', 'hid'],
	...['bluetooth', 'midi', 'accelerometer', 'gyroscope', 'magnetometer', 'clipboard-read'],
	...['publickey-credentials-get', 'identity-credentials-get', 'screen-wake-lock', 'web-share']
]
	.map((name) => `${name}=()`)
	.join(', ');

/** The answer at that address. `origin` is this site's own. */
export function strangerFrame(request: Request, origin: string): Response {
	// A browser says what it fetches a document for. Opened by itself it is nothing to look at.
	const dest = request.headers.get('sec-fetch-dest');
	if (dest !== null && dest !== 'iframe') {
		return new Response('There is nothing here.', { status: 404 });
	}
	const site = JSON.stringify(origin);
	const script = `(function () {
	if (window.parent === window) return;
	window.addEventListener('message', function take(event) {
		if (event.source !== window.parent || event.origin !== ${site}) return;
		var message = event.data;
		if (!message || message.tiles !== 'document' || typeof message.html !== 'string') return;
		window.removeEventListener('message', take);
		document.open();
		document.write(message.html);
		document.close();
	});
	window.parent.postMessage('${FRAME_READY}', ${site});
})();`;
	return new Response(
		`<!doctype html><html><head><meta charset="utf-8"><script>${script}</script></head><body></body></html>`,
		{
			headers: {
				'Content-Type': 'text/html; charset=utf-8',
				'Content-Security-Policy': POLICY,
				'Connection-Allowlist': '(response-origin)',
				'X-DNS-Prefetch-Control': 'off',
				'Permissions-Policy': DEVICE,
				'Referrer-Policy': 'no-referrer',
				'X-Content-Type-Options': 'nosniff',
				'X-Robots-Tag': 'noindex, nofollow',
				// `no-transform`: nothing in between writes a script of its own into it.
				'Cache-Control': 'no-store, no-transform'
			}
		}
	);
}
