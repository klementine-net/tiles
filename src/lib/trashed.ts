/*
 * A tile went to the trash by this person's hand: from one of its menus (its name in its bar,
 * its row in the rail or in a list, its tab) or dropped on the Trash in the rail. A page that
 * shows that tile has nothing left to show and leaves, and it need not be the page the menu
 * was on: the desktop window's rail and tabs stand around the tabs' pages, each a page of its
 * own. So it is said to every page of this app in this browser, and the tile's page listens
 * (the tile's route).
 */

const CHANNEL = 'tiles.trashed';

/** Says that the tile `id` went to the trash. */
export function sayTrashed(id: string): void {
	try {
		const channel = new BroadcastChannel(CHANNEL);
		channel.postMessage(id);
		channel.close();
	} catch {
		// No channel: the tile's page says the tile is gone, where it would have left.
	}
}

/** Hears which tile went to the trash; returns what stops the listening. */
export function onTrashed(heard: (id: string) => void): () => void {
	let channel: BroadcastChannel;
	try {
		channel = new BroadcastChannel(CHANNEL);
	} catch {
		return () => {};
	}
	channel.onmessage = (event) => {
		if (typeof event.data === 'string') heard(event.data);
	};
	return () => channel.close();
}
