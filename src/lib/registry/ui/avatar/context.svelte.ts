import { getContext, hasContext, setContext } from 'svelte';
import type { AvatarImageLoadingStatus } from 'bits-ui';
import type { AvatarSize } from './variants.js';

/*
 * Shared between the Avatar parts. Not exported from index.ts: the parts are the API.
 * The root owns the loading status (bound to bits-ui) and the size, the image announces that it
 * exists, and the fallback decides from both when its initials may show (and how many letters).
 */

const ROOT = Symbol('planner-ui.avatar');

export class AvatarState {
	/** True while an AvatarImage is mounted: the fallback then waits before showing initials. */
	hasImage = $state(false);
	/**
	 * True once the fallback has shown its initials while the photo was still loading (set before
	 * the photo arrives): the photo then waits for them to fade out before it fades in.
	 */
	initialsShown = $state(false);
	#status: () => AvatarImageLoadingStatus;
	#size: () => AvatarSize;

	constructor(status: () => AvatarImageLoadingStatus, size: () => AvatarSize) {
		this.#status = status;
		this.#size = size;
	}

	get status() {
		return this.#status();
	}

	get size() {
		return this.#size();
	}
}

export function setAvatar(state: AvatarState) {
	setContext(ROOT, state);
}

export function getAvatar(part: string): AvatarState {
	if (!hasContext(ROOT)) throw new Error(`<${part}> must be used inside <Avatar>`);
	return getContext(ROOT);
}
