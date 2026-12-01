/* Handing the person a file of what is on their screen. Browser only. */

/** A title as a file name: letters, digits, spaces, `_` and `-`; `fallback` when nothing is left. */
export function fileName(title: string, fallback: string): string {
	return title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || fallback;
}

/** Saves `text` as a file named `name`. */
export function downloadFile(name: string, text: string, type: string) {
	const url = URL.createObjectURL(new Blob([text], { type }));
	const a = document.createElement('a');
	a.href = url;
	a.download = name;
	a.click();
	URL.revokeObjectURL(url);
}
