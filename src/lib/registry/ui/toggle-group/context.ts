import { getContext, hasContext, setContext } from 'svelte';
import type { ToggleSize, ToggleVariant } from '#lib/registry/ui/toggle/index.js';

// Shared between ToggleGroup and its items. Not exported from index.ts: the parts are the API.
export type ToggleGroupContext = {
	readonly variant: ToggleVariant;
	readonly size: ToggleSize;
	/**
	 * `type="single"` with a picked option among the enabled items: that option is the group's one
	 * tab stop (the radio pattern), not the first one.
	 */
	readonly tabStop: string | undefined;
	/** Items register their value (and whether they can take focus); returns the unregister. */
	register(item: { value: string; disabled: boolean }): () => void;
};

const KEY = Symbol('klementine-ui.toggle-group');

export function setToggleGroup(ctx: ToggleGroupContext) {
	setContext(KEY, ctx);
}

export function getToggleGroup(part: string): ToggleGroupContext {
	if (!hasContext(KEY)) throw new Error(`<${part}> must be used inside <ToggleGroup>`);
	return getContext(KEY);
}
