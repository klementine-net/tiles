import { getContext, hasContext, setContext } from 'svelte';

// Whether an Item sits in an ItemGroup (a list), so it can take the listitem role.
const KEY = Symbol('item-group');

export function setItemGroup() {
	setContext(KEY, true);
}

export function inItemGroup(): boolean {
	return hasContext(KEY) && getContext<boolean>(KEY) === true;
}
