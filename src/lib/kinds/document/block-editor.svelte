<script lang="ts">
	import './picture.css';
	import type { ComponentProps } from 'svelte';
	import TextT from 'phosphor-svelte/lib/TextT';
	import TextHOne from 'phosphor-svelte/lib/TextHOne';
	import TextHTwo from 'phosphor-svelte/lib/TextHTwo';
	import TextHThree from 'phosphor-svelte/lib/TextHThree';
	import CodeBlock from 'phosphor-svelte/lib/CodeBlock';
	import ListBullets from 'phosphor-svelte/lib/ListBullets';
	import ListNumbers from 'phosphor-svelte/lib/ListNumbers';
	import ListChecks from 'phosphor-svelte/lib/ListChecks';
	import Quotes from 'phosphor-svelte/lib/Quotes';
	import Image from 'phosphor-svelte/lib/Image';
	import Minus from 'phosphor-svelte/lib/Minus';
	import {
		Editor,
		EditorContent,
		EditorBlockMenu,
		EditorBlockMenuItem,
		EditorBlockMenuEmpty,
		EditorBlockMenuShortcut,
		type EditorDoc
	} from '#lib/registry/ui/editor/index.js';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * The registry's block editor as this app composes it, in its words: the text flat on the
	 * page and the `/` menu with every block. Its tools are not here: they stand flat in the
	 * tile's head (format-bar.svelte), not in a bar that floats over the selection. `value` is
	 * the document it starts with; `bind:editor` is the TipTap instance, for a live document
	 * that brings others' changes in (live-editor.ts) and for the tools in the head;
	 * `aria-label` names the textbox, `contentClass` sizes the text's room. Other attributes
	 * (`extensions`) go to the editor.
	 */
	let {
		value = $bindable(),
		editor = $bindable(null),
		placeholder,
		'aria-label': ariaLabel,
		'aria-describedby': ariaDescribedby,
		contentClass,
		onpicture,
		...restProps
	}: Omit<ComponentProps<typeof Editor>, 'children' | 'value'> & {
		value?: EditorDoc;
		'aria-label': string;
		contentClass?: string;
		/** Opens the chooser for pictures. */
		onpicture: () => void;
	} = $props();

	// A row's other names, from one comma-separated message („todo, task, checklist“).
	const words = (list: string) =>
		list
			.split(',')
			.map((word) => word.trim())
			.filter(Boolean);
</script>

<Editor bind:value bind:editor {placeholder} {...restProps}>
	<EditorContent aria-label={ariaLabel} aria-describedby={ariaDescribedby} class={contentClass} />

	<EditorBlockMenu aria-label={m.editor_blocks()}>
		<EditorBlockMenuEmpty>{m.editor_no_match()}</EditorBlockMenuEmpty>
		<EditorBlockMenuItem block="paragraph" keywords={words(m.editor_keywords_text())}
			><TextT aria-hidden="true" />{m.editor_text()}</EditorBlockMenuItem
		>
		<EditorBlockMenuItem block="heading-1" keywords={words(m.editor_keywords_heading_1())}>
			<TextHOne aria-hidden="true" />{m.editor_heading_1()}<EditorBlockMenuShortcut
				>#</EditorBlockMenuShortcut
			>
		</EditorBlockMenuItem>
		<EditorBlockMenuItem block="heading-2" keywords={words(m.editor_keywords_heading_2())}>
			<TextHTwo aria-hidden="true" />{m.editor_heading_2()}<EditorBlockMenuShortcut
				>##</EditorBlockMenuShortcut
			>
		</EditorBlockMenuItem>
		<EditorBlockMenuItem block="heading-3" keywords={words(m.editor_keywords_heading_3())}>
			<TextHThree aria-hidden="true" />{m.editor_heading_3()}<EditorBlockMenuShortcut
				>###</EditorBlockMenuShortcut
			>
		</EditorBlockMenuItem>
		<EditorBlockMenuItem block="bullet-list" keywords={words(m.editor_keywords_bullet_list())}>
			<ListBullets aria-hidden="true" />{m.editor_bullet_list()}<EditorBlockMenuShortcut
				>-</EditorBlockMenuShortcut
			>
		</EditorBlockMenuItem>
		<EditorBlockMenuItem block="ordered-list" keywords={words(m.editor_keywords_ordered_list())}>
			<ListNumbers aria-hidden="true" />{m.editor_ordered_list()}<EditorBlockMenuShortcut
				>1.</EditorBlockMenuShortcut
			>
		</EditorBlockMenuItem>
		<EditorBlockMenuItem block="task-list" keywords={words(m.editor_keywords_task_list())}>
			<ListChecks aria-hidden="true" />{m.editor_task_list()}<EditorBlockMenuShortcut
				>[]</EditorBlockMenuShortcut
			>
		</EditorBlockMenuItem>
		<EditorBlockMenuItem block="blockquote" keywords={words(m.editor_keywords_quote())}>
			<Quotes aria-hidden="true" />{m.editor_quote()}<EditorBlockMenuShortcut
				>&gt;</EditorBlockMenuShortcut
			>
		</EditorBlockMenuItem>
		<EditorBlockMenuItem block="divider" keywords={words(m.editor_keywords_divider())}>
			<Minus aria-hidden="true" />{m.editor_divider()}<EditorBlockMenuShortcut
				>---</EditorBlockMenuShortcut
			>
		</EditorBlockMenuItem>
		<!-- The line it was asked for on stays, without what was typed; the picture takes its place. -->
		<EditorBlockMenuItem
			block="paragraph"
			keywords={words(m.editor_keywords_picture())}
			onSelect={onpicture}><Image aria-hidden="true" />{m.editor_picture()}</EditorBlockMenuItem
		>
		<EditorBlockMenuItem block="code-block" keywords={words(m.editor_keywords_code_block())}>
			<CodeBlock aria-hidden="true" />{m.editor_code_block()}<EditorBlockMenuShortcut
				>```</EditorBlockMenuShortcut
			>
		</EditorBlockMenuItem>
	</EditorBlockMenu>
</Editor>
