<script lang="ts" module>
	import { tv } from '#lib/utils.js';

	/**
	 * The keyboard highlight of a row, shared by every menu, Select, Combobox and Command row: the
	 * house focus ring (2px `--focus-ring`, 2px out, so it runs concentric with the menu's corner)
	 * while the last input was a key (`data-modality="keyboard"` from installFocusModality), on
	 * top of the tint. A pointer only gets the tint. Forced colours: the highlighted row in
	 * `Highlight` / `HighlightText` (the recess is stripped there), with `forced-color-adjust:
	 * none` on that row so the browser's text backplate does not paint over it.
	 *
	 * `menuHighlightRing.highlighted` for `data-highlighted` rows; `.selected` for Command's
	 * `data-selected` rows. Literal class lists, so Tailwind sees them.
	 */
	export const menuHighlightRing = {
		highlighted: [
			'in-data-[modality=keyboard]:data-highlighted:outline-2 in-data-[modality=keyboard]:data-highlighted:outline-solid',
			'in-data-[modality=keyboard]:data-highlighted:outline-offset-2 in-data-[modality=keyboard]:data-highlighted:outline-focus',
			'forced-colors:data-highlighted:forced-color-adjust-none forced-colors:data-highlighted:bg-[Highlight] forced-colors:data-highlighted:text-[HighlightText] forced-colors:data-highlighted:[&_svg]:text-[HighlightText]'
		].join(' '),
		selected: [
			'in-data-[modality=keyboard]:data-selected:outline-2 in-data-[modality=keyboard]:data-selected:outline-solid',
			'in-data-[modality=keyboard]:data-selected:outline-offset-2 in-data-[modality=keyboard]:data-selected:outline-focus',
			'forced-colors:data-selected:forced-color-adjust-none forced-colors:data-selected:bg-[Highlight] forced-colors:data-selected:text-[HighlightText] forced-colors:data-selected:[&_svg]:text-[HighlightText]'
		].join(' ')
	};

	/*
	 * One row of a menu, shared by every item part: a leading Phosphor icon in ink 2. Rows are one
	 * of many, so they are flat and sit tight: no gaps, separation by alignment, the highlighted row
	 * (pointer or arrow keys) takes the soft tint at once; from the arrow keys it also wears the
	 * focus ring (menuHighlightRing). On a coarse pointer every row grows to 44px (a stacked row
	 * cannot borrow touch area from its neighbours).
	 *   size default  32px rows in body type, 18px glyphs, radius sm 10 (in a 6px-padded menu);
	 *   size sm       28px rows in tab type at regular weight, 16px glyphs, radius sm 10 (in a
	 *                 4px-padded menu): the compact menu of a desktop app (Menubar `sm`).
	 * The parts read the size from their menu (getMenuSize); call this with it.
	 * `inset` keeps a row without an icon in line with rows that have one (the icon column: the
	 * words start 38px in, 32px at sm); checkbox and radio items always reserve that column for
	 * their mark.
	 */
	export const menuItemVariants = tv({
		base: [
			'relative flex w-full cursor-pointer items-center text-start text-cream-ink outline-none select-none',
			'data-highlighted:bg-cream-strong',
			menuHighlightRing.highlighted,
			'data-disabled:cursor-not-allowed data-disabled:opacity-45',
			'[&_svg]:shrink-0 [&>svg]:text-cream-ink-2'
		],
		variants: {
			size: {
				default: "min-h-8 gap-2.5 rounded-sm px-2.5 py-1 text-body pointer-coarse:min-h-11 [&_svg:not([class*='size-'])]:size-4.5",
				sm: "min-h-7 gap-2 rounded-sm px-2 py-0.5 text-tab font-normal pointer-coarse:min-h-11 [&_svg:not([class*='size-'])]:size-4"
			},
			inset: { true: '', false: '' },
			variant: {
				default: '',
				/** Deletes something: the red word and icon (as the destructive Button's word). */
				destructive: 'text-danger-ink [&>svg]:text-danger-ink data-highlighted:bg-danger-surface'
			}
		},
		compoundVariants: [
			{ inset: true, size: 'default', class: 'ps-9.5' },
			{ inset: true, size: 'sm', class: 'ps-8' }
		],
		defaultVariants: { size: 'default', inset: false, variant: 'default' }
	});

	/** Where a checkbox or radio item's mark sits: the icon column, centred on the first line. */
	export const menuItemMark = { default: 'start-2.5', sm: 'start-2' } as const;
</script>

<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { getMenuSize } from './context.js';

	/**
	 * DropdownMenuItem: one action. A leading icon (Phosphor, `aria-hidden`) in ink 2, the words,
	 * and optionally a DropdownMenuShortcut at the end. `inset` lines a row without an icon up with
	 * rows that have one. `disabled` dims it and skips it with the keys. Its size is its menu's
	 * (DropdownMenuContent `size`).
	 *
	 * Choosing it fires `onSelect` and closes the menu (`closeOnSelect={false}` keeps it open).
	 *
	 * @example
	 * <DropdownMenuItem onSelect={rename}>
	 *   <PencilSimple aria-hidden="true" />Umbenennen
	 *   <DropdownMenuShortcut><Kbd>R</Kbd></DropdownMenuShortcut>
	 * </DropdownMenuItem>
	 */
	let {
		ref = $bindable(null),
		class: className,
		inset = false,
		variant = 'default',
		...restProps
	}: DropdownMenuPrimitive.ItemProps & {
		/** Indent a row without an icon to line up with rows that have one. */
		inset?: boolean;
		/** `destructive` for a row that deletes (the red word, the rose recess when highlighted). */
		variant?: 'default' | 'destructive';
	} = $props();

	const menu = getMenuSize();
</script>

<DropdownMenuPrimitive.Item
	bind:ref
	data-slot="dropdown-menu-item"
	data-inset={inset || undefined}
	data-variant={variant}
	data-size={menu.size}
	class={cn(menuItemVariants({ size: menu.size, inset, variant }), className)}
	{...restProps}
/>
