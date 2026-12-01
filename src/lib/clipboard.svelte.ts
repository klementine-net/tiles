/**
 * Copies text and is `copied` for two seconds after, for a button that swaps its label.
 * `copy` resolves false when the browser refuses the clipboard.
 */
export class Copier {
	copied = $state(false);
	#timer: ReturnType<typeof setTimeout> | undefined;

	async copy(text: string): Promise<boolean> {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			return false;
		}
		this.copied = true;
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => (this.copied = false), 2000);
		return true;
	}
}
