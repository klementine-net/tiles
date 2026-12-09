import { updateAnswer, type UpdateAnswer } from '#lib/update.js';

const STORE = 'tiles.updates';
/** A window that stays open for days asks again; the server asks GitHub once a day at most. */
const AGAIN = 6 * 60 * 60 * 1000;

function kept(): boolean {
	try {
		return localStorage.getItem(STORE) !== 'off';
	} catch {
		// No storage: as a first visit.
		return true;
	}
}

/**
 * Whether a newer version of Tiles is out, shared by the mark on the rail's Settings key and
 * Settings › General, which says which version and where its download is. The person can turn
 * the looking off there (kept on this device): then no page asks the server, and the server
 * asks nobody. `load` once in the browser.
 */
class Updates {
	/** The person lets Tiles look: on until they turn it off on this device. */
	on = $state(true);
	/** What the server said last; null before it has answered. */
	answer = $state<UpdateAnswer | null>(null);
	#asking = false;

	/** The newer version's number, when one is out. */
	get latest(): string | null {
		return this.on && this.answer?.state === 'newer' ? this.answer.latest : null;
	}

	/** This is the newest version, as far as the server could ask. */
	get current(): boolean {
		return this.on && this.answer?.state === 'current';
	}

	/**
	 * This copy looks for new versions at all (one somebody downloaded): it answered so, or the
	 * looking was turned off here, which only such a copy offers.
	 */
	get offered(): boolean {
		return !this.on || (this.answer !== null && this.answer.state !== 'off');
	}

	load() {
		this.on = kept();
		// Another page of the app on this device turned it on or off.
		window.addEventListener('storage', (event) => {
			if (event.key === STORE || event.key === null) this.#follow(kept());
		});
		setInterval(() => void this.look(), AGAIN);
		void this.look();
	}

	set(on: boolean) {
		try {
			if (on) localStorage.removeItem(STORE);
			else localStorage.setItem(STORE, 'off');
		} catch {
			// No storage: it holds until this page is left.
		}
		this.#follow(on);
	}

	#follow(on: boolean) {
		this.on = on;
		if (on) void this.look();
	}

	/** Asks the server, while the person lets it. What was known stays when an ask fails. */
	async look() {
		if (!this.on || this.#asking) return;
		this.#asking = true;
		try {
			const response = await fetch('/api/update');
			const answer = response.ok ? updateAnswer(await response.json()) : null;
			if (answer) this.answer = answer;
		} catch {
			// The server did not answer: nothing new is known.
		} finally {
			this.#asking = false;
		}
	}
}

export const updates = new Updates();
