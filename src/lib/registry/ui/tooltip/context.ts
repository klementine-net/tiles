import { getContext, setContext } from 'svelte';

// Between Tooltip and TooltipTrigger: a touch long press on the trigger opens the tooltip for it.
// Not exported from index.ts: the parts are the API.
export type TooltipPress = {
	readonly open: boolean;
	/** Open for the trigger with this id (a long press). */
	openFor(triggerId: string): void;
	close(): void;
};

const KEY = Symbol('tooltip-press');

export function setTooltipPress(press: TooltipPress) {
	setContext(KEY, press);
}

export function getTooltipPress(): TooltipPress | undefined {
	return getContext<TooltipPress | undefined>(KEY);
}
