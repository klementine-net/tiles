import { getContext, hasContext, setContext } from 'svelte';

/*
 * Between Popover and PopoverContent (not exported: the parts are the API). bits-ui keeps its own
 * state private; PopoverContent needs to close the popover when Tab leaves it.
 */
export type PopoverContext = {
	/** Closes the popover as a press outside would (`onOpenChange(false)`). */
	close: () => void;
};

const KEY = Symbol('klementine-ui.popover');

export function setPopover(context: PopoverContext) {
	return setContext(KEY, context);
}

/** The Popover around this point, if it is ours (a bits-ui Popover.Root has none). */
export function findPopover(): PopoverContext | null {
	return hasContext(KEY) ? getContext(KEY) : null;
}
