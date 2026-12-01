import { getContext, hasContext, setContext } from 'svelte';
import type { ToggleSize } from '#lib/registry/ui/toggle/index.js';

// Shared between the parts. Not exported from index.ts: the parts are the API.
export type ToolbarContext = { readonly orientation: 'horizontal' | 'vertical' };
export type ToolbarGroupVariant = 'default' | 'segmented';
export type ToolbarGroupContext = { readonly size: ToggleSize; readonly variant: ToolbarGroupVariant };

const ROOT = Symbol('klementine-ui.toolbar');
const GROUP = Symbol('klementine-ui.toolbar-group');

export function setToolbar(ctx: ToolbarContext) {
	setContext(ROOT, ctx);
}

export function getToolbar(part: string): ToolbarContext {
	if (!hasContext(ROOT)) throw new Error(`<${part}> must be used inside <Toolbar>`);
	return getContext(ROOT);
}

export function setToolbarGroup(ctx: ToolbarGroupContext) {
	setContext(GROUP, ctx);
}

export function getToolbarGroup(part: string): ToolbarGroupContext {
	if (!hasContext(GROUP)) throw new Error(`<${part}> must be used inside <ToolbarGroup>`);
	return getContext(GROUP);
}
