/*
 * Looking for a newer version of Tiles. It is the one call this app makes that nobody pressed a
 * key for, so it is small: one question to GitHub about this project's latest release, at most
 * once a day, to which this app adds a client name and nothing else. Only a copy the desktop
 * app started asks at all, and only when one of its pages asks this server (which a page does
 * while the person lets it: Settings › General). Nothing is downloaded and nothing is installed.
 */
import { newerThan, versionOf, type UpdateAnswer } from '../update.ts';
import { showWindow } from './window.ts';

/** GitHub's answer about the project's latest release: no drafts, no pre-releases. */
const LATEST = 'https://api.github.com/repos/klementine-net/tiles/releases/latest';

const HOUR = 60 * 60 * 1000;
/** How long an answer holds before GitHub is asked again. */
const HOLDS = 24 * HOUR;
/** How long after an ask that failed the next one waits. */
const AGAIN = HOUR;
/** How long GitHub may take to answer. */
const WAIT = 5000;

/** Asks for the newest version; null when it cannot be had. Never rejects. */
export type Ask = () => Promise<string | null>;

/**
 * Asks GitHub for the newest release's version. The request names the client („Tiles“) and
 * what it accepts, and this app adds nothing else: no version, no id, no cookie. (Node's fetch
 * adds its own to every request: which languages and encodings it takes, `sec-fetch-mode`.)
 */
export async function askGitHub(fetcher: typeof fetch = fetch): Promise<string | null> {
	try {
		const response = await fetcher(LATEST, {
			headers: { accept: 'application/vnd.github+json', 'user-agent': 'Tiles' },
			signal: AbortSignal.timeout(WAIT)
		});
		if (!response.ok) return null;
		const body = (await response.json()) as { tag_name?: unknown } | null;
		const version = versionOf(body?.tag_name);
		return version ? version.join('.') : null;
	} catch {
		// No network, an answer that took too long or was not JSON: not known.
		return null;
	}
}

/**
 * The newest version, asked for at most once a day; after an ask that failed, again an hour
 * later. What was known before a failure stays known, and asks that arrive together share one.
 */
export class Looker {
	#ask: Ask;
	#now: () => number;
	#latest: string | null = null;
	#next = 0;
	#asking: Promise<string | null> | null = null;

	constructor(ask: Ask = () => askGitHub(), now: () => number = Date.now) {
		this.#ask = ask;
		this.#now = now;
	}

	latest(): Promise<string | null> {
		if (this.#now() < this.#next) return Promise.resolve(this.#latest);
		this.#asking ??= this.#ask()
			.catch(() => null)
			.then((found) => {
				this.#next = this.#now() + (found ? HOLDS : AGAIN);
				if (found) this.#latest = found;
				this.#asking = null;
				return this.#latest;
			});
		return this.#asking;
	}
}

const looker = new Looker();

/**
 * Whether this copy looks at all: only one the desktop app started, which is a copy somebody
 * downloaded. A host is kept up to date by whoever runs it, a checkout with `git pull`.
 */
export const looks = (): boolean => showWindow() !== undefined;

/** The answer for a copy that runs `current`. */
export async function answerFor(
	current: string,
	from: Looker = looker,
	on: boolean = looks()
): Promise<UpdateAnswer> {
	if (!on) return { state: 'off' };
	const latest = await from.latest();
	if (!latest) return { state: 'unknown' };
	return newerThan(latest, current) ? { state: 'newer', latest } : { state: 'current' };
}
