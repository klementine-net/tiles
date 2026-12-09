<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/*
	 * The bar floats, so it is the floating surface (shadow-float) as a pill around the Toolbar's
	 * keys; the keys inside are a set, flat. `charcoal` is the dark pill in both themes (Claude's
	 * tool bar): the charcoal block's surface, its inks and accent re-based inside, so the keys'
	 * recess and ink follow.
	 */
	export const editorToolbarVariants = tv({
		base: 'rounded-full p-0',
		variants: {
			variant: {
				default: '',
				charcoal: [
					'bg-charcoal-surface text-charcoal-ink',
					'[--cream-ink:var(--charcoal-ink)] [--cream-ink2:var(--charcoal-ink2)] [--cream-ink3:var(--charcoal-ink2)]',
					'[--cream-strong:var(--charcoal-sunk)] [--cream-sunk:var(--charcoal-inset)] [--cream-recess:var(--charcoal-inset)] [--cream-edge:var(--charcoal-sunk)]',
					'[--focus-ring:var(--charcoal-accent)] [--sky-ink:var(--charcoal-accent)]'
				]
			}
		},
		defaultVariants: { variant: 'default' }
	});

	export type EditorToolbarVariant = VariantProps<typeof editorToolbarVariants>['variant'];
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { Popover as PopoverPrimitive } from 'bits-ui';
	import { NodeSelection } from '@tiptap/pm/state';
	import { Plugin, PluginKey } from '@tiptap/pm/state';
	import { posToDOMRect, type ChainedCommands } from '@tiptap/core';
	import { floatingSurface } from '#lib/registry/ui/popover/index.js';
	import { Toolbar } from '#lib/registry/ui/toolbar/index.js';
	import { cn } from '#lib/utils.js';
	import { getEditorContext } from './context.svelte.js';
	import { setEditorToolbar } from './toolbar-context.js';

	/**
	 * EditorToolbar: the bar over a selection. It appears above selected words once the pointer
	 * lets go (or at once when the selection was made with the keyboard: no animation then), follows
	 * the selection as it grows, and stays away while typing, inside a code block, on a picked
	 * divider and while the `/` menu is open. Escape, a press elsewhere or its close key hide it
	 * until the selection changes.
	 *
	 * Keyboard: Alt+F10 moves focus into the bar (the arrows walk it, as in every Toolbar; Enter or
	 * Space presses a key and focus stays, for a second key); Escape or Tab goes back to the text with
	 * the selection kept. Mod+K opens its link field.
	 *
	 * The floating surface as a pill (shadow-float, the layer's surface), 8px above the selection,
	 * below it when there is no room; it grows from 97% out of the selection with a fade (quick, on
	 * settle) and leaves as a press-length fade. `variant="charcoal"`: the dark pill in both themes.
	 *
	 * Children are the bar's parts: EditorToolbarMenu (the block kind, a key with a caret),
	 * EditorToolbarGroup with EditorToolbarToggles (marks, the link, lists), EditorToolbarSeparator,
	 * EditorToolbarClose (×) and EditorToolbarLinkInput (shown in place of the keys while a link is
	 * edited). `aria-label` names the bar („Textformat“).
	 *
	 * @example
	 * <EditorToolbar aria-label="Textformat">
	 *   <EditorToolbarGroup aria-label="Schrift">
	 *     <EditorToolbarToggle format="bold" aria-label="Fett"><TextB aria-hidden="true" /></EditorToolbarToggle>
	 *   </EditorToolbarGroup>
	 *   <EditorToolbarSeparator />
	 *   <EditorToolbarClose aria-label="Schließen" />
	 *   <EditorToolbarLinkInput aria-label="Link-Adresse" placeholder="https://…" />
	 * </EditorToolbar>
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'default',
		'aria-label': ariaLabel,
		children,
		...restProps
	}: Omit<PopoverPrimitive.ContentProps, 'children' | 'child' | 'aria-label' | 'customAnchor'> & {
		/** Names the bar („Textformat“). */
		'aria-label': string;
		/** `default` (the layer's surface, light in light) or `charcoal` (dark in both themes). */
		variant?: EditorToolbarVariant;
		children?: Snippet;
	} = $props();

	const context = getEditorContext('EditorToolbar');

	/** A pointer is down in the text (a selection being dragged): the bar waits for it to let go. */
	let pointerSelecting = $state(false);
	/** Focus is in the text or in one of the editor's floating parts. */
	let focusInside = $state(false);
	/** The selection the bar was dismissed for (`from:to`); a new one brings it back. */
	let dismissedAt = $state<string | null>(null);
	let menuOpen = $state(false);
	let linkEditing = $state(false);
	let linkDraft = $state('');

	const selectionKey = $derived.by(() => {
		void context.tick;
		const editor = context.editor;
		if (!editor || editor.isDestroyed) return null;
		const { from, to } = editor.state.selection;
		return `${from}:${to}`;
	});

	// Shown, MECE: no editor / read only / the block menu open → hidden; a link being edited or a
	// menu of the bar open → shown; otherwise a text selection outside code, not mid-drag, with
	// focus inside, not dismissed for this selection.
	const open = $derived.by(() => {
		void context.tick;
		const editor = context.editor;
		if (!editor || editor.isDestroyed || !context.editable || context.blockMenuOpen) return false;
		if (linkEditing || menuOpen) return true;
		const { selection } = editor.state;
		if (selection.empty || selection instanceof NodeSelection || editor.isActive('codeBlock')) return false;
		if (pointerSelecting || !(focusInside || context.focusWithin())) return false;
		return dismissedAt !== selectionKey;
	});

	// A dismissal holds for one selection: once the caret collapses, the next selection brings the bar back.
	$effect(() => {
		void context.tick;
		const editor = context.editor;
		if (dismissedAt !== null && editor && !editor.isDestroyed && editor.state.selection.empty) dismissedAt = null;
	});

	// Focus moves in steps (the text blurs before the bar's key takes focus): ask once it has landed.
	$effect(() => {
		let timer = 0;
		const recheck = () => {
			clearTimeout(timer);
			timer = window.setTimeout(() => (focusInside = context.focusWithin()));
		};
		const down = (event: PointerEvent) => {
			if (event.button !== 0) return;
			const textbox = context.textbox();
			if (textbox?.contains(event.target as Node)) pointerSelecting = true;
		};
		const up = () => {
			if (pointerSelecting) pointerSelecting = false;
		};
		document.addEventListener('focusin', recheck);
		document.addEventListener('focusout', recheck);
		document.addEventListener('pointerdown', down, true);
		window.addEventListener('pointerup', up, true);
		window.addEventListener('pointercancel', up, true);
		return () => {
			clearTimeout(timer);
			document.removeEventListener('focusin', recheck);
			document.removeEventListener('focusout', recheck);
			document.removeEventListener('pointerdown', down, true);
			window.removeEventListener('pointerup', up, true);
			window.removeEventListener('pointercancel', up, true);
		};
	});

	function focusText() {
		context.editor?.commands.focus(undefined, { scrollIntoView: false });
	}

	function dismiss() {
		const inside = !!ref?.contains(document.activeElement);
		dismissedAt = selectionKey;
		linkEditing = false;
		menuOpen = false;
		if (inside) focusText();
	}

	function editLink() {
		const editor = context.editor;
		if (!editor) return;
		if (editor.state.selection.empty) {
			if (!editor.isActive('link')) return;
			editor.commands.extendMarkRange('link');
		}
		linkDraft = (editor.getAttributes('link').href as string | undefined) ?? '';
		linkEditing = true;
	}

	function endLink(result?: { href: string | null }) {
		const editor = context.editor;
		linkEditing = false;
		if (!editor) return;
		if (!result) return focusText();
		const chain = editor.chain().focus(undefined, { scrollIntoView: false }).extendMarkRange('link');
		(result.href ? chain.setLink({ href: result.href }) : chain.unsetLink()).run();
	}

	function run(fromKeyboard: boolean, command: (chain: ChainedCommands) => ChainedCommands) {
		const editor = context.editor;
		if (!editor) return;
		const chain = editor.chain();
		command(fromKeyboard ? chain : chain.focus(undefined, { scrollIntoView: false })).run();
	}

	setEditorToolbar({
		get linkEditing() {
			return linkEditing;
		},
		get linkDraft() {
			return linkDraft;
		},
		editLink,
		endLink,
		run,
		setMenuOpen: (next) => (menuOpen = next),
		dismiss
	});

	// Alt+F10 into the bar, Mod+K to the link field: keys of the text, so a plugin of the editor.
	$effect(() => {
		const editor = context.editor;
		if (!editor) return;
		const key = new PluginKey('klementineEditorToolbar');
		// Untracked: registering redraws the textbox, which reads the context's attributes.
		untrack(() => editor.registerPlugin(
			new Plugin({
				key,
				props: {
					handleKeyDown: (_view, event) => {
						if (event.key === 'F10' && event.altKey) {
							const first = ref?.querySelector<HTMLElement>('[data-slot=toolbar] [tabindex="0"]');
							if (!open || !first) return false;
							first.focus();
							return true;
						}
						if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
							if (!context.editable) return false;
							editLink();
							return linkEditing;
						}
						return false;
					}
				}
			})
		));
		return () => {
			if (!editor.isDestroyed) untrack(() => editor.unregisterPlugin(key));
		};
	});

	// Tab leaves the bar back into the text (the bar sits in a portal at the end of the page).
	function handleKeydown(event: KeyboardEvent) {
		if (event.key !== 'Tab' || event.defaultPrevented) return;
		event.preventDefault();
		dismiss();
		focusText();
	}

	// Pressing a key never takes focus from the text (the link field may).
	function keepFocus(event: MouseEvent) {
		if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
	}

	// The selection on screen, read every frame while open. Made on first use: DOMRect does not
	// exist on the server, and an Editor may render there.
	let last: DOMRect | undefined;
	const anchor = {
		getBoundingClientRect() {
			last ??= new DOMRect();
			const editor = context.editor;
			if (!editor || editor.isDestroyed || !context.textbox()?.isConnected) return last;
			const { from, to } = editor.state.selection;
			last = posToDOMRect(editor.view, from, to);
			return last;
		}
	};
</script>

<PopoverPrimitive.Root {open} onOpenChange={(next) => !next && dismiss()}>
	<PopoverPrimitive.Portal>
		<PopoverPrimitive.Content
			bind:ref
			data-slot="editor-toolbar"
			data-variant={variant}
			data-editor-owner={context.id}
			customAnchor={anchor}
			side="top"
			align="center"
			sideOffset={8}
			collisionPadding={8}
			updatePositionStrategy="always"
			trapFocus={false}
			escapeKeydownBehavior={linkEditing ? 'ignore' : 'close'}
			onOpenAutoFocus={(event) => event.preventDefault()}
			onCloseAutoFocus={(event) => event.preventDefault()}
			onmousedown={keepFocus}
			onkeydown={handleKeydown}
			class={cn(
				floatingSurface,
				editorToolbarVariants({ variant }),
				'origin-(--bits-popover-content-transform-origin)',
				/* a selection made with the keyboard: the bar is simply there (no animation) */
				'in-data-[modality=keyboard]:transition-none',
				className
			)}
			{...restProps}
		>
			<Toolbar
				aria-label={ariaLabel}
				data-link-editing={linkEditing || undefined}
				class="bg-transparent text-inherit shadow-none data-link-editing:*:not-data-[slot=editor-toolbar-link-input]:hidden"
			>
				{@render children?.()}
			</Toolbar>
		</PopoverPrimitive.Content>
	</PopoverPrimitive.Portal>
</PopoverPrimitive.Root>
