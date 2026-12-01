<script lang="ts">
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import {
		isError,
		rangeName,
		SheetError,
		type Editor,
		type Range
	} from '@klementine/svelte-sheet';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuRadioGroup,
		DropdownMenuRadioItem,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { ToolbarButton } from '#lib/registry/ui/toolbar/index.js';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * Which kind of cell the selected cells are (plain, a checkbox, a dropdown, a small graph),
	 * and beside it a dropdown's options, to be typed. Sits in the sheet's toolbar. A graph's
	 * range is its cell's entry: the entry bar shows it as `=SPARKLINE(B2:B5)` and takes it.
	 *
	 * Picking a kind acts on the whole selection and reads its state from the selected cell. A
	 * dropdown starts with the values the selected cells hold as its options; a graph with the
	 * numbers to the left of its cell. The field takes the keys while it is typed in: Enter keeps
	 * what it reads, Escape drops it, and both hand the keys back through `onleave`.
	 */
	let { editor, onleave }: { editor: Editor; onleave: () => void } = $props();

	const PLAIN = 'plain';
	const anchor = $derived(editor.anchor.get());
	const kind = $derived(editor.kindOf(anchor.row, anchor.col));
	const name = $derived(kind?.kind ?? PLAIN);
	/** A plain cell, then every kind the editor knows. */
	const kinds = $derived([PLAIN, ...editor.getUtils().keys()]);

	const KIND_NAMES: Record<string, () => string> = {
		plain: m.sheet_kind_plain,
		checkbox: m.sheet_kind_checkbox,
		dropdown: m.sheet_kind_dropdown,
		sparkline: m.sheet_kind_sparkline
	};
	// A kind this app has no word for goes by the name its records carry.
	const word = (kind: string) => KIND_NAMES[kind]?.() ?? kind;

	/** A dropdown's options, as the field reads them. */
	const options = $derived.by(() => {
		if (kind?.kind !== 'dropdown') return null;
		const list = Array.isArray(kind.props?.options) ? kind.props.options : [];
		return list.join(', ');
	});
	/** True while the field reads something the dropdown did not take. */
	let refused = $state(false);
	$effect(() => {
		// Another cell, or other options: what was refused is no longer in the field.
		void [anchor, options];
		refused = false;
	});

	/** The cells the field's text is typed for: the selection when the field took the keys. */
	let typedFor = $state<Range | null>(null);
	let field: HTMLInputElement | null = null;
	const same = (a: Range, b: Range) =>
		a.top === b.top && a.left === b.left && a.bottom === b.bottom && a.right === b.right;

	$effect(() => {
		if (!typedFor) return;
		// A press on another cell moves the selection before the field lets go of the keys: what
		// the field reads is kept first, for the cells it was typed for.
		const away = (event: PointerEvent) => {
			if (field && event.target !== field) keep(field.value);
		};
		window.addEventListener('pointerdown', away, true);
		return () => window.removeEventListener('pointerdown', away, true);
	});

	/**
	 * The values the selected cells hold, each once: what a new dropdown offers. An option is
	 * what a person would type, so a number is taken as the number (4.5), not as its cell shows
	 * it (€4.50): the cells then hold options of their own list.
	 */
	function optionsHere(): string[] {
		const { top, left, bottom, right } = editor.range;
		const found: string[] = [];
		for (let row = top; row <= bottom && row < top + 500; row++) {
			for (let col = left; col <= right && col < left + 20; col++) {
				const value = editor.value(row, col);
				const text =
					typeof value === 'boolean' ? (value ? 'TRUE' : 'FALSE') : isError(value) ? '' : value;
				if (text === null || text === '') continue;
				if (!found.includes(String(text)) && found.length < 50) found.push(String(text));
			}
		}
		return found;
	}

	/** The numbers that end to the left of the selected cell, in its row: what a new graph draws. */
	function numbersBeside(): string {
		const { row, col } = editor.anchor.peek();
		let first = col;
		while (first > 0 && typeof editor.value(row, first - 1) === 'number') first--;
		return first === col ? '' : rangeName({ top: row, bottom: row, left: first, right: col - 1 });
	}

	function choose(next: string) {
		if (next === PLAIN) return editor.setKind(null);
		try {
			// A kind the cell already is keeps its setting; a new one starts from the cells.
			if (next === 'dropdown' && name !== next) editor.setKind(next, { options: optionsHere() });
			// The same graph `=SPARKLINE(…)` typed into the cell makes.
			else if (next === 'sparkline' && name !== next) {
				editor.setKind(next, { range: numbersBeside() });
			} else editor.setKind(next, name === next ? kind?.props : undefined);
		} catch (error) {
			if (!(error instanceof SheetError)) throw error;
			// What the cells hold made no setting the kind takes: it starts with its own.
			editor.setKind(next);
		}
	}

	/** Keeps what the field reads as the dropdown's options; false when they are not taken. */
	function keep(text: string): boolean {
		if (options === null || text === options) return true;
		// Typed for other cells than the selected ones: kept when the press came, or left.
		if (typedFor && !same(typedFor, editor.range)) return true;
		const list = text
			.split(',')
			.map((option) => option.trim())
			.filter((option) => option !== '');
		// The same options written another way ("a,b" for "a, b") change nothing.
		const now: unknown[] = Array.isArray(kind?.props?.options) ? kind.props.options : [];
		if (list.length === now.length && list.every((option, n) => option === now[n])) return true;
		try {
			// The options change; what else the kind keeps on the cell stays.
			editor.setKind(name, { ...kind?.props, options: list });
			refused = false;
		} catch (error) {
			if (!(error instanceof SheetError)) throw error;
			refused = true;
		}
		return !refused;
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.isComposing) return;
		const field = event.currentTarget as HTMLInputElement;
		if (event.key === 'Enter') {
			event.preventDefault();
			if (keep(field.value)) onleave();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			field.value = options ?? '';
			refused = false;
			onleave();
		}
	}
</script>

<DropdownMenu>
	<DropdownMenuTrigger>
		{#snippet child({ props })}
			<ToolbarButton {...props} aria-label="{m.sheet_kind_label()}: {word(name)}">
				{word(name)}
				<CaretDown aria-hidden="true" class="size-3" />
			</ToolbarButton>
		{/snippet}
	</DropdownMenuTrigger>
	<DropdownMenuContent
		side="bottom"
		align="start"
		onCloseAutoFocus={(event: Event) => {
			// The keys go back to the grid, not to the menu's button.
			event.preventDefault();
			onleave();
		}}
	>
		<DropdownMenuRadioGroup value={name} onValueChange={choose}>
			{#each kinds as each (each)}
				<DropdownMenuRadioItem value={each}>{word(each)}</DropdownMenuRadioItem>
			{/each}
		</DropdownMenuRadioGroup>
	</DropdownMenuContent>
</DropdownMenu>
{#if options !== null}
	<Input
		size="sm"
		class="h-8 w-56 flex-none rounded-md text-label"
		value={options}
		aria-label={m.sheet_options_label()}
		aria-invalid={refused}
		placeholder={m.sheet_options_hint()}
		spellcheck="false"
		autocomplete="off"
		onfocus={(event: FocusEvent) => {
			field = event.currentTarget as HTMLInputElement;
			typedFor = { ...editor.range };
		}}
		onblur={(event: FocusEvent) => {
			keep((event.currentTarget as HTMLInputElement).value);
			typedFor = null;
			field = null;
		}}
		{onkeydown}
	/>
	<!-- error: the dropdown did not take what the field reads; the field keeps it, to be put right -->
	{#if refused}<span class="refused" role="alert">{m.sheet_options_refused()}</span>{/if}
{/if}

<style>
	.refused {
		flex: none;
		padding-left: 8px;
		color: var(--danger-ink);
		font-size: var(--text-label);
		white-space: nowrap;
	}
</style>
