import { LIMITS } from '../errors.ts';
import { ArtifactError } from '../live/error.ts';

/*
 * A connection's address: where its MCP server answers. The token goes to it in a header, so
 * it is reached over HTTPS; plain HTTP only on the machine Tiles runs on (a server run beside
 * it for development). A name and password in the address are refused: the token field is
 * where a credential goes, and an address is shown to everyone in the workspace.
 */

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True for a host on this machine. */
const isLoopback = (host: string) => LOOPBACK.has(host) || host.endsWith('.localhost');

/** The address as someone typed it, checked: throws `connection_url_invalid`. */
export function checkAddress(value: string): string {
	const text = value.trim();
	let url: URL;
	try {
		url = new URL(text);
	} catch {
		throw new ArtifactError('connection_url_invalid', 'The address is not a URL.');
	}
	if (text.length > LIMITS.connectionUrl) {
		throw new ArtifactError(
			'connection_url_invalid',
			`An address is at most ${LIMITS.connectionUrl} characters.`
		);
	}
	if (url.username || url.password) {
		throw new ArtifactError(
			'connection_url_invalid',
			'The address holds a name or a password; put the credential in the token instead.'
		);
	}
	const secure = url.protocol === 'https:';
	const local = url.protocol === 'http:' && isLoopback(url.hostname);
	if (!secure && !local) {
		throw new ArtifactError(
			'connection_url_invalid',
			'The address starts with https:// (http:// only for a server on this machine).'
		);
	}
	return url.href;
}

/** The address as the workspace sees it: without what a query string or a fragment may hold. */
export function shownAddress(value: string): string {
	try {
		const url = new URL(value);
		return `${url.origin}${url.pathname === '/' ? '' : url.pathname}`;
	} catch {
		return '';
	}
}
