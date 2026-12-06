<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import LinkSimple from 'phosphor-svelte/lib/LinkSimple';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { linkHref } from '#lib/registry/ui/editor/blocks.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { Popover, PopoverContent, PopoverTrigger } from '#lib/registry/ui/popover/index.js';
	import { ToolbarButton } from '#lib/registry/ui/toolbar/index.js';

	/**
	 * The link key of a row of tools over an editor (a document's paper, a slide): pressed while
	 * the selection is in a link, and under it a small field for the address, with Save and, on
	 * a link, Remove. Only an address a link may lead to is taken (a web address, a mail address,
	 * a phone number). It stands inside a Toolbar.
	 *
	 * @example
	 * <Toolbar aria-label="Text format"><LinkTool {editor} /></Toolbar>
	 */
	let { editor }: { editor: Editor | null } = $props();

	// The selection's state is the editor's, not Svelte's: every change in it counts one up.
	let seen = $state(0);
	$effect(() => {
		const e = editor;
		if (!e) return;
		const changed = () => seen++;
		e.on('transaction', changed);
		return () => void e.off('transaction', changed);
	});
	const linked = $derived.by(() => {
		void seen;
		return !!editor && editor.isActive('link');
	});

	let linking = $state(false);
	let address = $state('');
	let refused = $state(false);
	function openLink(open: boolean) {
		linking = open;
		if (open) {
			address = (editor?.getAttributes('link').href as string | undefined) ?? '';
			refused = false;
		}
	}
	function saveLink(event: SubmitEvent) {
		event.preventDefault();
		const href = linkHref(address);
		// Something was typed that is no address this app links to (a script, a file).
		if (address.trim() && !href) return void (refused = true);
		const chain = editor?.chain().focus().extendMarkRange('link');
		if (href) chain?.setLink({ href }).run();
		else chain?.unsetLink().run();
		linking = false;
	}
	function removeLink() {
		editor?.chain().focus().extendMarkRange('link').unsetLink().run();
		linking = false;
	}
</script>

<Popover bind:open={() => linking, openLink}>
	<PopoverTrigger>
		{#snippet child({ props })}
			<ToolbarButton
				{...props}
				size="icon"
				disabled={!editor}
				aria-label={m.editor_link()}
				aria-pressed={linked}
				title={m.editor_link()}
			>
				<LinkSimple aria-hidden="true" />
			</ToolbarButton>
		{/snippet}
	</PopoverTrigger>
	<PopoverContent side="bottom" align="start" class="w-80">
		<form class="link" onsubmit={saveLink}>
			<Input
				type="text"
				inputmode="url"
				autocomplete="off"
				aria-label={m.editor_link_address()}
				aria-invalid={refused || undefined}
				aria-describedby={refused ? 'link-refused' : undefined}
				placeholder={m.editor_link_placeholder()}
				bind:value={address}
				oninput={() => (refused = false)}
			/>
			{#if refused}
				<p id="link-refused" class="refused" role="alert">{m.editor_link_refused()}</p>
			{/if}
			<div class="link-keys">
				{#if linked}
					<Button type="button" size="xs" variant="quiet" onclick={removeLink}
						>{m.action_remove()}</Button
					>
				{/if}
				<Button type="submit" size="xs" variant="secondary">{m.action_save()}</Button>
			</div>
		</form>
	</PopoverContent>
</Popover>

<style>
	.link {
		display: grid;
		gap: 8px;
	}
	.link-keys {
		display: flex;
		justify-content: flex-end;
		gap: 6px;
	}
	.refused {
		margin: 0;
		color: var(--cream-ink2);
		font-size: var(--text-label);
	}
</style>
