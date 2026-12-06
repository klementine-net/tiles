import { getContext, setContext } from 'svelte';
import { readRef } from './ref.js';

/*
 * Where a screen finds a picture's file. In the app that is the app's own address for it
 * (src/routes/pictures), which asks whether the viewer may see it; a shared copy brings its
 * pictures along and says so once, around its screen.
 */

export type PictureSrc = (ref: string) => string | undefined;

const KEY = Symbol('pictures');

const inApp: PictureSrc = (ref) => {
	const picture = readRef(ref);
	return picture ? `/pictures/${picture.name}` : undefined;
};

/** The pictures a copy brought along, by name, as `data:` addresses. */
export function providePictures(pictures: Readonly<Record<string, string>>) {
	setContext<PictureSrc>(KEY, (ref) => {
		const name = readRef(ref)?.name;
		return name !== undefined && Object.hasOwn(pictures, name) ? pictures[name] : undefined;
	});
}

/** How this screen turns a reference into an address. Call it while the component is set up. */
export const usePictureSrc = (): PictureSrc => getContext<PictureSrc | undefined>(KEY) ?? inApp;
