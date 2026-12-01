<script lang="ts" module>
	/*
	 * The text on the page, flat (no well: the page is the field, as in Craft and Notion). Body type
	 * in full ink; blocks 8px apart, headings on the type scale with more air above than below, so
	 * a heading belongs to what follows it. Every size is a token or a spacing step, so the fine
	 * density scales it with the rest.
	 */
	export const editorProse = [
		'text-body text-cream-ink',
		/* the textbox: no ring (the page is the field), the accent's caret, a calm selection */
		'[&_[data-slot=editor-textbox]]:outline-none [&_[data-slot=editor-textbox]]:caret-sky-ink',
		'[&_[data-slot=editor-textbox]]:min-h-(--type-body-leading) [&_[data-slot=editor-textbox]]:break-words',
		'selection:bg-sky-sunk',
		/* rhythm: 8px between blocks, the first one flush */
		'[&_[data-slot=editor-textbox]>*+*]:mt-2 [&_li>*+*]:mt-1 [&_li+li]:mt-1',
		/* headings: display, headline, title (semibold): Notion's 30 / 22 / 17 on our scale */
		'[&_h1]:text-display [&_h2]:text-headline [&_h3]:text-title [&_h3]:font-semibold',
		'[&_[data-slot=editor-textbox]>h1:not(:first-child)]:mt-8 [&_[data-slot=editor-textbox]>h2:not(:first-child)]:mt-6 [&_[data-slot=editor-textbox]>h3:not(:first-child)]:mt-5',
		/* lists: the marker in ink 2, hanging in the gutter */
		'[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:ps-6 [&_ol]:ps-6 [&_li]:ps-0.5 [&_li::marker]:text-cream-ink-2',
		'[&_ul_ul]:list-[circle] [&_ul_ul_ul]:list-[square]',
		/* to-dos: no bullet, the circle in front (see the style block), done is quieter, never struck through */
		'[&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:ps-0',
		'[&_li[data-type=taskItem]]:flex [&_li[data-type=taskItem]]:items-start [&_li[data-type=taskItem]]:gap-2.5 [&_li[data-type=taskItem]]:ps-0',
		'[&_li[data-type=taskItem]>div]:mt-0 [&_li[data-type=taskItem]>div]:min-w-0 [&_li[data-type=taskItem]>div]:flex-1',
		'[&_li[data-type=taskItem][data-checked=true]>div]:text-cream-ink-2',
		'[&_li[data-type=taskItem]>label]:relative [&_li[data-type=taskItem]>label]:flex [&_li[data-type=taskItem]>label]:h-(--type-body-leading) [&_li[data-type=taskItem]>label]:shrink-0 [&_li[data-type=taskItem]>label]:items-center',
		/* the quote: a 2px rule in the line's colour, ink 2 */
		'[&_blockquote]:border-s-2 [&_blockquote]:border-line-strong [&_blockquote]:ps-4 [&_blockquote]:text-cream-ink-2',
		/* code: the recess, the theme's mono */
		'[&_code]:rounded-xs [&_code]:bg-cream-recess [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.875em]',
		'[&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-cream-recess [&_pre]:px-4 [&_pre]:py-3 [&_pre]:font-mono [&_pre]:text-[length:var(--type-label)] [&_pre]:leading-5 [&_pre]:[tab-size:2]',
		'[&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-[length:inherit]',
		/* the divider: a hairline; picked (a click, the arrows) it takes the accent */
		'[&_[data-slot=editor-textbox]>hr]:my-4 [&_hr]:h-px [&_hr]:border-0 [&_hr]:bg-line',
		'[&_hr.ProseMirror-selectednode]:bg-accent',
		/* links: quiet, as in Marker (the words in ink, a soft underline that deepens on hover) */
		'[&_a]:underline [&_a]:decoration-cream-edge [&_a]:decoration-[1.5px] [&_a]:underline-offset-4 [&_a:hover]:decoration-cream-ink-3',
		'[&_strong]:font-semibold'
	];
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { getEditorContext } from './context.svelte.js';

	/**
	 * EditorContent: the editable text, flat on the page (no well, no ring: the page is the
	 * field). Body type and the editor's block rhythm; headings on the type scale (display,
	 * headline, title), lists with their markers in ink 2, to-dos with the done circle (done is
	 * quieter ink, never struck through), quotes with a rule, code in the recess in the mono face,
	 * the divider a hairline. The caret is the accent's ink, a selection the sky wash.
	 *
	 * The textbox inside is TipTap's (role=textbox, aria-multiline): name it with `aria-label` or
	 * `aria-labelledby` here (they go to the textbox, not the wrapper), describe it with
	 * `aria-describedby`. `class` sets the wrapper: a reading measure with `max-w-[40rem]`, room
	 * with `min-h-*` (a press anywhere in it puts the caret at the end).
	 *
	 * @example
	 * <EditorContent aria-label="Notiz" class="max-w-[40rem] min-h-60" />
	 */
	let {
		ref = $bindable(null),
		class: className,
		'aria-label': ariaLabel,
		'aria-labelledby': ariaLabelledby,
		'aria-describedby': ariaDescribedby,
		onpointerdown,
		...restProps
	}: WithElementRef<Omit<HTMLAttributes<HTMLDivElement>, 'children'>, HTMLDivElement> = $props();

	const context = getEditorContext('EditorContent');

	$effect(() => {
		const attributes: Record<string, string> = {};
		if (ariaLabel) attributes['aria-label'] = ariaLabel;
		if (ariaLabelledby) attributes['aria-labelledby'] = ariaLabelledby;
		if (ariaDescribedby) attributes['aria-describedby'] = ariaDescribedby;
		context.textboxAttributes = attributes;
	});

	// TipTap appends its textbox into this wrapper (and takes it out again on unmount). Mounting
	// draws the textbox, which reads the context's attributes: untracked, or every change of them
	// would mount it anew (and lose focus).
	function mount(node: HTMLDivElement) {
		const editor = context.editor;
		if (!editor) return;
		untrack(() => editor.mount(node));
		return () => {
			if (!editor.isDestroyed) editor.unmount();
		};
	}

	// A press in the wrapper's empty room below the text puts the caret at the end, as on a page.
	function handlePointerdown(event: PointerEvent & { currentTarget: EventTarget & HTMLDivElement }) {
		onpointerdown?.(event);
		const editor = context.editor;
		if (event.defaultPrevented || event.target !== event.currentTarget || !editor || !context.editable) return;
		event.preventDefault();
		editor.commands.focus('end');
	}
</script>

<div
	bind:this={ref}
	data-slot="editor-content"
	class={cn(editorProse, className)}
	onpointerdown={handlePointerdown}
	{...restProps}
	{@attach mount}
></div>

<style>
	/* The placeholder: the first line of an empty editor, in ink 3, never selectable. */
	:global([data-slot='editor-textbox'] > .is-editor-empty:first-child::before) {
		content: attr(data-placeholder);
		float: inline-start;
		height: 0;
		color: var(--cream-ink3);
		pointer-events: none;
		user-select: none;
	}

	/*
	 * The to-do circle: TipTap's own checkbox drawn as the registry Checkbox's done circle at the
	 * text's size (the 28px circle is for entries, not lines): a 1.5px ring in ink 2, filled with
	 * the accent and its check when done (quick on settle; unticking fades faster, on press).
	 * Sized from the body leading, so it follows the density and the OS text size.
	 */
	:global([data-slot='editor-textbox'] li[data-type='taskItem'] > label > input[type='checkbox']) {
		--todo: calc(var(--type-body-leading) * 0.8);
		appearance: none;
		margin: 0;
		display: grid;
		place-content: center;
		width: var(--todo);
		height: var(--todo);
		border-radius: 9999px;
		box-shadow: inset 0 0 0 1.5px var(--cream-ink2);
		background: transparent;
		cursor: pointer;
		transition:
			box-shadow var(--dur-quick) var(--ease-settle),
			background-color var(--dur-quick) var(--ease-settle),
			scale var(--dur-quick) var(--ease-settle);
	}
	:global([data-slot='editor-textbox'] li[data-type='taskItem'] > label > input[type='checkbox']:hover) {
		background: var(--cream-strong);
		box-shadow: inset 0 0 0 1.5px var(--cream-ink);
	}
	:global([data-slot='editor-textbox'] li[data-type='taskItem'] > label > input[type='checkbox']:active) {
		scale: 0.97;
		transition-duration: var(--dur-press);
	}
	:global([data-slot='editor-textbox'] li[data-type='taskItem'] > label > input[type='checkbox']::after) {
		content: '';
		width: calc(var(--todo) * 0.62);
		height: calc(var(--todo) * 0.62);
		background: var(--accent-ink);
		/* the check, drawn as a mask so it takes the ink */
		mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5.5 12.5l4.25 4.25L18.5 8'/%3E%3C/svg%3E")
			center / contain no-repeat;
		opacity: 0;
		transition: opacity var(--dur-press) var(--ease-exit);
	}
	:global([data-slot='editor-textbox'] li[data-type='taskItem'] > label > input[type='checkbox']:checked) {
		background: var(--accent);
		box-shadow: inset 0 0 0 1.5px var(--accent);
	}
	:global([data-slot='editor-textbox'] li[data-type='taskItem'] > label > input[type='checkbox']:checked::after) {
		opacity: 1;
		transition: opacity var(--dur-quick) var(--ease-settle);
	}
	:global([data-slot='editor-textbox'] li[data-type='taskItem'] > label > input[type='checkbox']:focus-visible) {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	/* Read only: the circle shows the state, it is not a control. */
	:global([data-slot='editor-textbox'][contenteditable='false'] li[data-type='taskItem'] > label > input[type='checkbox']) {
		pointer-events: none;
		cursor: default;
	}
	@media (prefers-reduced-motion: reduce) {
		:global([data-slot='editor-textbox'] li[data-type='taskItem'] > label > input[type='checkbox']:active) {
			scale: none;
		}
	}
	@media (forced-colors: active) {
		:global([data-slot='editor-textbox'] li[data-type='taskItem'] > label > input[type='checkbox']) {
			outline: 1px solid CanvasText;
			outline-offset: -1px;
		}
		:global([data-slot='editor-textbox'] li[data-type='taskItem'] > label > input[type='checkbox']:checked) {
			forced-color-adjust: none;
			background: Highlight;
		}
	}
</style>
