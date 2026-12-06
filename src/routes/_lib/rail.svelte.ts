/**
 * The rail's width, whether it is hidden and which of its folders stand open, kept on this device (localStorage: a per-device
 * convenience, gone in a private window). Read once the window is in the browser (`load`), so
 * the server and the first paint draw the default.
 */
export const RAIL_WIDTH = { min: 184, initial: 216, max: 360 } as const;

const WIDTH_KEY = 'tiles.rail.width';
const HIDDEN_KEY = 'tiles.rail.hidden';
const OPEN_KEY = 'tiles.rail.open';

const clamp = (width: number) =>
	Math.round(Math.min(RAIL_WIDTH.max, Math.max(RAIL_WIDTH.min, width)));

class Rail {
	width = $state<number>(RAIL_WIDTH.initial);
	hidden = $state(false);
	/** The folders that show their tiles in the rail, by id. */
	open = $state<string[]>([]);

	/** What this device kept, if anything. */
	load() {
		try {
			const width = Number(localStorage.getItem(WIDTH_KEY));
			if (width) this.width = clamp(width);
			this.hidden = localStorage.getItem(HIDDEN_KEY) === '1';
			const open: unknown = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]');
			if (Array.isArray(open)) this.open = open.filter((id) => typeof id === 'string');
		} catch {
			// No storage: the default holds.
		}
	}

	resize(width: number) {
		this.width = clamp(width);
		try {
			localStorage.setItem(WIDTH_KEY, String(this.width));
		} catch {
			// No storage: the width holds until the page is left.
		}
	}

	/** Opens a folder in the rail, or closes it. */
	fold(id: string) {
		this.open = this.open.includes(id) ? this.open.filter((one) => one !== id) : [...this.open, id];
		try {
			// Folders that are gone drop out as others are opened: the list stays short.
			localStorage.setItem(OPEN_KEY, JSON.stringify(this.open.slice(-50)));
		} catch {
			// No storage: it holds until the page is left.
		}
	}

	toggle(hidden = !this.hidden) {
		this.hidden = hidden;
		try {
			localStorage.setItem(HIDDEN_KEY, hidden ? '1' : '0');
		} catch {
			// No storage: it holds until the page is left.
		}
	}
}

export const rail = new Rail();
