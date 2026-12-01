<script lang="ts">
	import Circle from 'phosphor-svelte/lib/Circle';
	import CircleHalf from 'phosphor-svelte/lib/CircleHalf';
	import LineSegment from 'phosphor-svelte/lib/LineSegment';
	import Minus from 'phosphor-svelte/lib/Minus';
	import Scribble from 'phosphor-svelte/lib/Scribble';
	import AlignBottom from 'phosphor-svelte/lib/AlignBottom';
	import AlignCenterVertical from 'phosphor-svelte/lib/AlignCenterVertical';
	import AlignTop from 'phosphor-svelte/lib/AlignTop';
	import TextAlignCenter from 'phosphor-svelte/lib/TextAlignCenter';
	import TextAlignLeft from 'phosphor-svelte/lib/TextAlignLeft';
	import TextAlignRight from 'phosphor-svelte/lib/TextAlignRight';
	import {
		ALIGNS,
		COLORS,
		DEFAULT_STYLE,
		FILLS,
		FONTS,
		LOOKS,
		OPACITIES,
		SIZES,
		VALIGNS,
		type ColorName,
		type Editor,
		type ShapeStyle,
		type SizeName,
		type StyleKey
	} from '@klementine/svelte-draw';
	import { TooltipProvider } from '#lib/registry/ui/tooltip/index.js';
	import type { BoardLabels } from './labels.js';
	import StyleRow from './style-row.svelte';
	import Swatch from './swatch.svelte';

	/**
	 * The board's style panel: the look of what is selected, or of the next shape when nothing
	 * is. One row for each style the selected kinds have (a line has no fill, a text has a
	 * typeface); every row always has one pick. Nothing shows for kinds with no styles (a
	 * frame). It hangs under the tool row's style key (tool-bar.svelte), inside the canvas's
	 * root, where the engine's colours are named.
	 *
	 * @example
	 * <StylePanel {editor} {labels} />
	 */
	let { editor, labels }: { editor: Editor; labels: BoardLabels } = $props();

	// What is in a selected group speaks for the group.
	const shapes = $derived(editor.getLeaves(editor.getSelectedShapes()));
	// The first selected shape speaks for the selection.
	const style = $derived({ ...DEFAULT_STYLE, ...(shapes[0]?.style ?? editor.style.get()) });
	const rows = $derived.by(() => {
		const order: StyleKey[] = [
			'color',
			'fill',
			'size',
			'look',
			'font',
			'align',
			'valign',
			'opacity'
		];
		if (shapes.length === 0) {
			// Nothing selected: the styles of what the picked tool is most likely to make.
			const text = editor.tool === 'text';
			return order.filter((key) =>
				text
					? key !== 'fill' && key !== 'look' && key !== 'valign'
					: key !== 'font' && key !== 'align' && key !== 'valign'
			);
		}
		const used = new Set(shapes.flatMap((shape) => editor.util(shape.kind).styles));
		return order.filter((key) => used.has(key));
	});

	/** What a row needs to show its pick and to set it. */
	function pick<K extends StyleKey>(key: K, read = (value: string) => value as ShapeStyle[K]) {
		return {
			value: String(style[key]),
			onpick: (value: string) => editor.setStyle({ [key]: read(value) } as Partial<ShapeStyle>)
		};
	}
	/** The choices of a row: each value with its name from the labels. */
	const named = <T extends string>(values: readonly T[], words: Record<T, string>) =>
		values.map((value) => ({ value: value as string, label: words[value] }));

	const sizeWeight = { s: 'thin', m: 'regular', l: 'bold', xl: 'fill' } as const;
	const percent = (value: number) => `${Math.round(value * 100)}%`;
</script>

{#if rows.length > 0}
	<TooltipProvider>
		<div
			role="group"
			aria-label={labels.style}
			class="flex w-fit flex-col gap-1 rounded-lg bg-layer p-1.5 shadow-float"
		>
			{#if rows.includes('color')}
				<StyleRow
					label={labels.color}
					options={named(COLORS, labels.colors)}
					{...pick('color')}
					class="grid grid-cols-4 gap-0.5"
				>
					{#snippet item(name)}<Swatch color={name as ColorName} />{/snippet}
				</StyleRow>
			{/if}
			{#if rows.includes('fill')}
				<StyleRow
					label={labels.fill}
					options={named(FILLS, labels.fills)}
					{...pick('fill')}
					class="grid grid-cols-4 gap-0.5"
				>
					{#snippet item(name)}
						{#if name === 'none'}<Circle aria-hidden="true" />
						{:else if name === 'tint'}<CircleHalf aria-hidden="true" />
						{:else if name === 'pattern'}<Circle weight="duotone" aria-hidden="true" />
						{:else}<Circle weight="fill" aria-hidden="true" />{/if}
					{/snippet}
				</StyleRow>
			{/if}
			{#if rows.includes('size')}
				<StyleRow
					label={labels.size}
					options={named(SIZES, labels.sizes)}
					{...pick('size')}
					class="grid grid-cols-4 gap-0.5"
				>
					{#snippet item(name)}
						<Minus weight={sizeWeight[name as SizeName]} aria-hidden="true" />
					{/snippet}
				</StyleRow>
			{/if}
			{#if rows.includes('look')}
				<StyleRow
					label={labels.look}
					options={named(LOOKS, labels.looks)}
					{...pick('look')}
					class="grid grid-cols-4 gap-0.5"
				>
					{#snippet item(name)}
						{#if name === 'sketch'}<Scribble aria-hidden="true" />
						{:else if name === 'precise'}<LineSegment aria-hidden="true" />
						{:else}
							<svg class="dash-icon" viewBox="0 0 16 16" aria-hidden="true">
								<path d="M2,8H14" stroke-dasharray={name === 'dashed' ? '3.2 2.4' : '0.1 3'} />
							</svg>
						{/if}
					{/snippet}
				</StyleRow>
			{/if}
			{#if rows.includes('font')}
				<StyleRow
					label={labels.font}
					options={named(FONTS, labels.fonts)}
					{...pick('font')}
					class="grid grid-cols-4 gap-0.5"
				>
					{#snippet item(name)}
						<span class="font-sample" data-font={name} aria-hidden="true">Aa</span>
					{/snippet}
				</StyleRow>
			{/if}
			{#if rows.includes('align')}
				<StyleRow
					label={labels.align}
					options={named(ALIGNS, labels.aligns)}
					{...pick('align')}
					class="flex gap-0.5"
				>
					{#snippet item(name)}
						{#if name === 'start'}<TextAlignLeft aria-hidden="true" />
						{:else if name === 'middle'}<TextAlignCenter aria-hidden="true" />
						{:else}<TextAlignRight aria-hidden="true" />{/if}
					{/snippet}
				</StyleRow>
			{/if}
			{#if rows.includes('valign')}
				<StyleRow
					label={labels.valign}
					options={named(VALIGNS, labels.valigns)}
					{...pick('valign')}
					class="flex gap-0.5"
				>
					{#snippet item(name)}
						{#if name === 'top'}<AlignTop aria-hidden="true" />
						{:else if name === 'middle'}<AlignCenterVertical aria-hidden="true" />
						{:else}<AlignBottom aria-hidden="true" />{/if}
					{/snippet}
				</StyleRow>
			{/if}
			{#if rows.includes('opacity')}
				<StyleRow
					label={labels.opacity}
					options={OPACITIES.map((value) => ({
						value: String(value),
						label: `${labels.opacity} ${percent(value)}`
					}))}
					{...pick('opacity', Number)}
					class="grid grid-cols-5 gap-0"
					itemClass="w-auto min-w-0 px-0"
				>
					{#snippet item(value)}
						<Swatch opacity={Number(value)} />
					{/snippet}
				</StyleRow>
			{/if}
		</div>
	</TooltipProvider>
{/if}

<style>
	/* A dashed or dotted line, and a typeface's sample, in the engine's own typefaces. */
	.dash-icon {
		width: 1em;
		height: 1em;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
		stroke-linecap: round;
	}
	.font-sample {
		font-family: var(--kd-font-sans);
		font-size: 13px;
		line-height: 1;
	}
	.font-sample[data-font='hand'] {
		font-family: var(--kd-font-hand);
		font-weight: 600;
		font-size: 16px;
	}
	.font-sample[data-font='serif'] {
		font-family: var(--kd-font-serif);
	}
	.font-sample[data-font='mono'] {
		font-family: var(--kd-font-mono);
	}
</style>
