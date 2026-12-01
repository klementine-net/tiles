<script lang="ts" module>
	import { getContext, hasContext, setContext } from 'svelte';
	import type { EditorBlock } from './blocks.js';

	// Between EditorBlockMenu and its items.
	type BlockMenuContext = { insert: (block: EditorBlock) => void };
	const KEY = Symbol('klementine-ui.editor-block-menu');

	export function getBlockMenu(part: string): BlockMenuContext {
		if (!hasContext(KEY)) throw new Error(`<${part}> must be used inside <EditorBlockMenu>`);
		return getContext(KEY);
	}
	function setBlockMenu(context: BlockMenuContext) {
		setContext(KEY, context);
	}
</script>

<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import { Command as CommandPrimitive, Popover as PopoverPrimitive } from 'bits-ui';
	import { posToDOMRect, type Editor } from '@tiptap/core';
	import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
	import { floatingSurface } from '#lib/registry/ui/popover/index.js';
	import { Command, CommandList } from '#lib/registry/ui/command/index.js';
	import { cn } from '#lib/utils.js';
	import { getEditorContext } from './context.svelte.js';
	import { setBlock } from './blocks.js';

	/**
	 * EditorBlockMenu: the `/` menu. Typing `/` at the start of a line or after a space opens a
	 * list of blocks under the caret; the words typed after the slash filter it, ↑ / ↓ move the
	 * highlight, Enter (or a press) turns the line into that block and removes the `/…`. Escape,
	 * a space, moving the caret away, or deleting the slash closes it, and the typed text stays.
	 * Focus never leaves the text: the textbox points at the highlighted row
	 * (`aria-activedescendant`). Not in code blocks, not while read only.
	 *
	 * The Command list on the Popover's floating surface, 288px wide, 6px under the slash. It
	 * appears and leaves with a press-length fade and no travel, as the Command dialog (it is
	 * opened from the keyboard, many times a day).
	 *
	 * Children are EditorBlockMenuItems (and an EditorBlockMenuEmpty for no match, groups with
	 * CommandGroup if wanted). `aria-label` names the list („Blöcke“). The words of every row are
	 * the caller's; a row matches on its words and its `keywords`.
	 *
	 * @example
	 * <EditorBlockMenu aria-label="Blöcke">
	 *   <EditorBlockMenuEmpty>Keine Treffer</EditorBlockMenuEmpty>
	 *   <EditorBlockMenuItem block="heading-1" keywords={['h1', 'Titel']}>
	 *     <TextHOne aria-hidden="true" />Überschrift 1<EditorBlockMenuShortcut>#</EditorBlockMenuShortcut>
	 *   </EditorBlockMenuItem>
	 * </EditorBlockMenu>
	 */
	let {
		ref = $bindable(null),
		class: className,
		'aria-label': ariaLabel,
		children,
		...restProps
	}: Omit<PopoverPrimitive.ContentProps, 'children' | 'child' | 'aria-label' | 'customAnchor'> & {
		/** Names the list of blocks („Blöcke“). */
		'aria-label': string;
		children?: Snippet;
	} = $props();

	const context = getEditorContext('EditorBlockMenu');

	/** Where the `/` sits that opened the menu; null while closed. */
	let slash = $state<number | null>(null);
	/** What was typed after it: the filter. */
	let query = $state('');
	/** The highlighted row (its words), bits-ui Command's value. */
	let highlighted = $state('');
	let command = $state<HTMLElement | null>(null);
	// A `/` typed just now, at this position: armed once the transaction has put it there.
	let typed: number | null = null;

	const open = $derived(slash !== null);
	$effect(() => {
		context.blockMenuOpen = open;
	});

	function close() {
		slash = null;
		query = '';
	}

	// After every transaction: the menu follows its slash, or closes.
	function follow(editor: Editor, transaction: Transaction) {
		if (typed !== null) {
			const at = typed;
			typed = null;
			if (editor.state.doc.textBetween(at, at + 1) === '/') slash = at;
		} else if (slash !== null && transaction.docChanged) {
			const mapped = transaction.mapping.mapResult(slash, 1);
			slash = mapped.deleted ? null : mapped.pos;
		}
		if (slash === null) return close();
		const { selection } = editor.state;
		const caret = selection.$from;
		if (!selection.empty || !context.editable || slash < caret.start() || slash >= caret.pos) return close();
		const text = editor.state.doc.textBetween(slash, caret.pos);
		// A space (or the slash gone) ends it: „/ “ is just a slash.
		if (!text.startsWith('/') || /\s/.test(text)) return close();
		query = text.slice(1);
	}

	// The keys that belong to the menu while it is open; focus stays in the text.
	function handleKey(event: KeyboardEvent) {
		if (slash === null) return false;
		if (event.key === 'Escape') {
			close();
			return true;
		}
		if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return false;
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return false;
		// Nothing matches: Enter is a new line again.
		if (event.key === 'Enter' && !command?.querySelector('[data-command-item][data-selected]')) {
			close();
			return false;
		}
		// The Command handles its own keys (highlight, scroll into view, choose): hand them over.
		command?.dispatchEvent(new KeyboardEvent('keydown', { key: event.key, bubbles: true, cancelable: true }));
		return true;
	}

	$effect(() => {
		const editor = context.editor;
		if (!editor) return;
		const key = new PluginKey('klementineBlockMenu');
		// Untracked: registering redraws the textbox, which reads the context's attributes.
		untrack(() => editor.registerPlugin(
			new Plugin({
				key,
				props: {
					handleTextInput(view, from, _to, text) {
						if (text !== '/' || !view.editable) return false;
						const at = view.state.doc.resolve(from);
						if (at.parent.type.spec.code) return false;
						const before = at.parentOffset === 0 ? '' : view.state.doc.textBetween(from - 1, from);
						if (before === '' || /\s/.test(before)) typed = from;
						return false;
					},
					handleKeyDown: (_view, event) => handleKey(event)
				}
			}),
			// Before the other keymaps: the lists' Enter must not split while a row is highlighted.
			(plugin, plugins) => [plugin, ...plugins]
		));
		const onTransaction = ({ editor, transaction }: { editor: Editor; transaction: Transaction }) =>
			follow(editor, transaction);
		editor.on('transaction', onTransaction);
		return () => {
			editor.off('transaction', onTransaction);
			if (!editor.isDestroyed) untrack(() => editor.unregisterPlugin(key));
		};
	});

	function insert(block: Parameters<typeof setBlock>[1]) {
		const editor = context.editor;
		if (!editor || slash === null) return;
		const range = { from: slash, to: editor.state.selection.from };
		close();
		setBlock(editor.chain().focus().deleteRange(range), block).run();
	}
	setBlockMenu({ insert });

	// The textbox is the combobox while the menu is open: it names the list and its highlighted row.
	$effect(() => {
		void highlighted;
		if (!open) {
			context.popupAttributes = {};
			return;
		}
		tick().then(() => {
			if (slash === null || !command) return;
			const list = command.querySelector<HTMLElement>('[data-command-list]');
			const row = command.querySelector<HTMLElement>('[data-command-item][data-selected]');
			const attributes: Record<string, string> = { 'aria-expanded': 'true', 'aria-autocomplete': 'list' };
			if (list?.id) attributes['aria-controls'] = list.id;
			if (row?.id) attributes['aria-activedescendant'] = row.id;
			context.popupAttributes = attributes;
		});
	});

	// The slash on screen, read every frame while open (the text may move under it).
	let last = new DOMRect();
	const anchor = {
		getBoundingClientRect() {
			const editor = context.editor;
			if (!editor || editor.isDestroyed || slash === null || !editor.view.dom?.isConnected) return last;
			last = posToDOMRect(editor.view, slash, slash + 1);
			return last;
		}
	};
</script>

<PopoverPrimitive.Root {open} onOpenChange={(next) => !next && close()}>
	<PopoverPrimitive.Portal>
		<PopoverPrimitive.Content
			bind:ref
			data-slot="editor-block-menu"
			data-editor-owner={context.id}
			customAnchor={anchor}
			side="bottom"
			align="start"
			sideOffset={6}
			updatePositionStrategy="always"
			trapFocus={false}
			escapeKeydownBehavior="ignore"
			onOpenAutoFocus={(event) => event.preventDefault()}
			onCloseAutoFocus={(event) => event.preventDefault()}
			onmousedown={(event) => event.preventDefault()}
			class={cn(
				floatingSurface,
				'flex w-72 max-w-[calc(100vw-calc(var(--spacing)*8))] flex-col overflow-hidden',
				/* the Command dialog's motion: a press-length fade, no travel, no growth */
				'duration-(--dur-press) motion-safe:data-starting-style:scale-100',
				className
			)}
			{...restProps}
		>
			<Command bind:ref={command} bind:value={highlighted} label={ariaLabel} loop class="rounded-none bg-transparent">
				<!-- The filter: what was typed after the slash (the field itself is the text) -->
				<CommandPrimitive.Input hidden tabindex={-1} value={query} />
				<CommandList class="pt-1.5">
					{@render children?.()}
				</CommandList>
			</Command>
		</PopoverPrimitive.Content>
	</PopoverPrimitive.Portal>
</PopoverPrimitive.Root>
