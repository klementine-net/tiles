<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { getEditorToolbar } from './toolbar-context.js';
	import { linkHref } from './blocks.js';

	/**
	 * EditorToolbarLinkInput: the link field. It stands in the bar in place of the keys while a
	 * link is edited (the Link key, Mod+K), a 36px well with the caret, focused, holding the
	 * selection's address if it has one. Enter links the selection (`example.org` becomes
	 * `https://example.org`, an address with @ a mailto; only http(s), mailto and tel are taken,
	 * anything else rings the field as invalid); Enter on an empty field unlinks it; Escape or
	 * leaving the field goes back to the keys and the text. `aria-label` is required
	 * („Link-Adresse“); the placeholder is a hint.
	 *
	 * @example
	 * <EditorToolbarLinkInput aria-label="Link-Adresse" placeholder="https://…" />
	 */
	let {
		ref = $bindable(null),
		class: className,
		onkeydown,
		onblur,
		...restProps
	}: WithElementRef<Omit<HTMLInputAttributes, 'value' | 'type'>, HTMLInputElement> & {
		/** Names the field („Link-Adresse“). */
		'aria-label': string;
	} = $props();

	const toolbar = getEditorToolbar('EditorToolbarLinkInput');

	let draft = $state('');
	let invalid = $state(false);

	function start(node: HTMLInputElement) {
		draft = toolbar.linkDraft;
		invalid = false;
		node.focus();
		node.select();
	}

	function handleKeydown(event: KeyboardEvent & { currentTarget: EventTarget & HTMLInputElement }) {
		onkeydown?.(event);
		if (event.defaultPrevented || event.isComposing) return;
		// The bar's arrow keys must not leave the field.
		if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) event.stopPropagation();
		if (event.key === 'Escape') {
			event.preventDefault();
			toolbar.endLink();
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			const href = linkHref(draft);
			if (draft.trim() && !href) {
				invalid = true;
				return;
			}
			toolbar.endLink({ href });
		}
	}

	function handleBlur(event: FocusEvent & { currentTarget: EventTarget & HTMLInputElement }) {
		onblur?.(event);
		if (toolbar.linkEditing) toolbar.endLink();
	}
</script>

{#if toolbar.linkEditing}
	<input
		bind:this={ref}
		bind:value={draft}
		type="url"
		inputmode="url"
		enterkeyhint="done"
		autocomplete="off"
		spellcheck="false"
		data-slot="editor-toolbar-link-input"
		aria-invalid={invalid || undefined}
		class={cn(
			'h-9 w-64 min-w-0 rounded-full bg-cream-recess px-3.5 text-body text-cream-ink shadow-[inset_0_0_0_1px_var(--line)] caret-sky-ink outline-none',
			'placeholder:text-cream-ink-3',
			'aria-invalid:shadow-[inset_0_0_0_1.5px_light-dark(var(--cream-ink),var(--cream-ink2))]',
			className
		)}
		oninput={() => (invalid = false)}
		onkeydown={handleKeydown}
		onblur={handleBlur}
		{...restProps}
		{@attach start}
	/>
{/if}
