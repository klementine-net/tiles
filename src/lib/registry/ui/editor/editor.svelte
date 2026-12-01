<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { Editor, type Extensions } from '@tiptap/core';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { EditorContext, setEditorContext } from './context.svelte.js';
	import { editorExtensions } from './extensions.js';
	import { emptyDoc, type EditorDoc } from './text.js';

	/**
	 * Editor: the block editor every Klementine app writes in instead of a textarea (TipTap, no
	 * React): paragraphs, headings, lists, to-dos, quotes, code, dividers, typed as in Notion
	 * (`# `, `- `, `1. `, `[] `, `> `, ``` ``` ```, `---`, `/` for the block menu). The root holds
	 * the TipTap instance and renders a plain wrapper; the parts place themselves: EditorContent
	 * (the text, flat on the page), EditorToolbar (floats over a selection), EditorBlockMenu (the
	 * `/` menu).
	 *
	 * `bind:value` is the ProseMirror JSON document (`EditorDoc`); store it as is and mirror it to
	 * plain text with `editorText(doc)` (search, previews), test it with `editorEmpty(doc)`. Bind a
	 * `$state.raw` (a deep `$state` proxy works, but is compared by content on every keystroke).
	 * Setting `value` from outside (a reset, another note) replaces the text without calling
	 * `onValueChange`; typing calls it with the new document.
	 *
	 * `placeholder` shows on the first line of an empty editor only (words from the caller).
	 * `readonly` shows the text without a caret, toolbar or menu (links open on click, to-dos
	 * cannot be ticked). `autofocus` puts the caret at the end once mounted.
	 *
	 * For an app that keeps the text itself (a live document others change at the same time):
	 * `extensions` adds TipTap extensions after the house ones (its own attributes, nodes or
	 * plugins; read once, when the editor is made), and `bind:editor` is the TipTap instance once
	 * mounted (null before and after), so a change from elsewhere can go in where it belongs
	 * instead of replacing the text through `value`.
	 *
	 * Shortcuts (TipTap's, plus ours): Mod+B / I / E (code) / Shift+S (strikethrough), Mod+K
	 * (link, with a toolbar), Mod+Alt+0–3 (text, headings), Mod+Shift+7 / 8 / 9 (numbered,
	 * bullet, to-do list), Mod+Shift+B (quote), Mod+Alt+C (code block), Mod+Enter (tick a to-do),
	 * Tab / Shift+Tab (nest a list item), Shift+Enter (line break), Mod+Z / Mod+Shift+Z.
	 *
	 * @example
	 * <Editor bind:value={note.body} placeholder="Notiz schreiben oder / für Blöcke">
	 *   <EditorContent aria-label="Notiz" />
	 *   <EditorToolbar aria-label="Textformat">…</EditorToolbar>
	 *   <EditorBlockMenu aria-label="Blöcke">…</EditorBlockMenu>
	 * </Editor>
	 */
	let {
		ref = $bindable(null),
		editor = $bindable(null),
		value = $bindable(),
		onValueChange,
		placeholder = '',
		readonly = false,
		autofocus = false,
		extensions = [],
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> & {
		/** The document (ProseMirror JSON). Undefined reads as empty. */
		value?: EditorDoc;
		/** Called with the new document after every change made in the editor. */
		onValueChange?: (value: EditorDoc) => void;
		/** The hint on the first line of an empty editor („Notiz schreiben …“). */
		placeholder?: string;
		/** Show the text only: no caret, no toolbar, no block menu. */
		readonly?: boolean;
		/** Put the caret at the end once the editor is mounted. */
		autofocus?: boolean;
		/** TipTap extensions added after the house ones; read once, when the editor is made. */
		extensions?: Extensions;
		/** The TipTap instance once mounted; null before and after. */
		editor?: Editor | null;
		children?: Snippet;
	} = $props();

	const uid = $props.id();
	const context = setEditorContext(new EditorContext(uid));

	// The last document this editor emitted (or was given): a `value` that is not it came from
	// outside and replaces the text.
	let emitted: EditorDoc | undefined;
	let emittedJson: string | undefined;

	// Created on the client only (TipTap needs the DOM); EditorContent mounts it.
	$effect(() => {
		const instance = untrack(() => createEditor());
		emitted = untrack(() => value);
		context.editor = instance;
		editor = instance;
		return () => {
			context.editor = null;
			editor = null;
			instance.destroy();
		};
	});

	function createEditor() {
		return new Editor({
			element: null,
			content: value ?? emptyDoc(),
			editable: !readonly,
			autofocus: autofocus ? 'end' : false,
			extensions: [...editorExtensions({ placeholder: () => placeholder }), ...extensions],
			editorProps: {
				attributes: () => ({
					...context.textboxAttributes,
					...context.popupAttributes,
					'aria-multiline': 'true',
					...(context.editable ? {} : { 'aria-readonly': 'true' }),
					'data-slot': 'editor-textbox'
				})
			},
			onUpdate: ({ editor }) => {
				const doc = editor.getJSON();
				emitted = doc;
				emittedJson = undefined;
				value = doc;
				onValueChange?.(doc);
			},
			onTransaction: () => context.tick++,
			onFocus: () => context.tick++,
			onBlur: () => context.tick++
		});
	}

	// A document from outside replaces the text (without an update of its own).
	$effect(() => {
		const next = value;
		const instance = context.editor;
		if (!instance || next === emitted) return;
		untrack(() => {
			// A deep $state proxy of what we emitted is not the same object: compare the content.
			emittedJson ??= JSON.stringify(emitted);
			const same = JSON.stringify(next) === emittedJson;
			emitted = next;
			if (same) return;
			emittedJson = undefined;
			instance.commands.setContent(next ?? emptyDoc(), { emitUpdate: false });
		});
	});

	$effect(() => {
		const editable = !readonly;
		context.editable = editable;
		const instance = context.editor;
		if (instance && instance.isEditable !== editable) untrack(() => instance.setEditable(editable, false));
	});

	// The textbox's attributes and the placeholder are read when the view redraws: redraw on change.
	$effect(() => {
		void placeholder;
		void context.textboxAttributes;
		void context.popupAttributes;
		void context.editable;
		const instance = context.editor;
		if (instance && !instance.isDestroyed) untrack(() => instance.view.dispatch(instance.state.tr.setMeta('addToHistory', false)));
	});
</script>

<div
	bind:this={ref}
	data-slot="editor"
	data-readonly={readonly || undefined}
	class={cn('group/editor relative', className)}
	{...restProps}
>
	{@render children?.()}
</div>
