<script lang="ts">
	import { getLocale } from '#lib/paraglide/runtime.js';
	import ChartLegend from './chart-legend.svelte';
	import ChartTooltip from './chart-tooltip.svelte';
	import { marksMove } from './marks-move.svelte.js';
	import {
		along,
		axisFormat,
		formatValue,
		fitLabel,
		labelRoom,
		labelSpan,
		niceScale,
		pickLabels,
		type Series
	} from './scale.js';

	/**
	 * A bar chart: amounts by label (categories, months), the series side by side in the theme's
	 * chart colours. Bars grow from zero, are at most 24px thick, round only at their data end,
	 * and keep a 2px gap. The pointer shows every series' value for the label it is over. With
	 * two or more series it carries a legend. At most four series: fold more before handing them in.
	 *
	 * @example
	 * <BarChart label="Sales by region" labels={['North', 'South']} series={[{ name: 'Sales', values: [42, 31] }]} />
	 */
	let {
		labels,
		series,
		label,
		height = 208,
		text
	}: {
		labels: string[];
		series: Series[];
		/** What the chart shows, for a screen reader. */
		label: string;
		height?: number;
		/** The size of its words in px, where it is drawn large (a slide). Default: the caption's. */
		text?: number;
	} = $props();

	const locale = getLocale();
	let width = $state(0);
	let at = $state<number | null>(null);
	const moves = marksMove(
		() => series.map((one) => one.values),
		() => width
	);

	const scale = $derived(
		niceScale(
			series.flatMap((one) => one.values),
			{ zero: true }
		)
	);
	const tick = $derived(axisFormat(scale, locale));
	const gutter = $derived(
		Math.max(...scale.ticks.map((t) => tick(t).length)) * (text ? text * 0.56 : 6.5) + 12
	);
	// The room one label along the bottom needs, and the strip the labels stand in.
	const room = $derived(labelRoom(labels, text ? text * 6 : 72, text));
	const foot = $derived(text ? text + 14 : 24);
	const plot = $derived({
		left: gutter,
		right: Math.max(gutter + 1, width - 12),
		top: 10,
		bottom: height - foot
	});
	const band = $derived(labels.length ? (plot.right - plot.left) / labels.length : 0);
	const y = (value: number) => plot.bottom - along(scale, value) * (plot.bottom - plot.top);
	// Each bar: as thick as the band allows beside its neighbours, 24px at most, 1px at least.
	const GAP = 2;
	const thick = $derived(
		Math.max(
			1,
			Math.min(24, (band * 0.72 - GAP * (series.length - 1)) / Math.max(1, series.length))
		)
	);
	const group = $derived(thick * series.length + GAP * (series.length - 1));
	const shown = $derived(pickLabels(labels.length, band, room));

	// The room one written label has, so that none reaches into the next.
	const span = $derived(
		Math.min(
			labelSpan(shown, band, plot.right - plot.left),
			(plot.right - plot.left) / Math.max(1, shown.length)
		)
	);

	/**
	 * Where each written label stands. Under its bars; where labels were left out, the first and
	 * the last stand at the plot's ends (a long one never leaves the chart), and one in between
	 * is written only where it is clear of both.
	 */
	const placed = $derived.by(() => {
		const under = (i: number) => plot.left + band * (i + 0.5);
		const middle = (i: number) => ({ i, x: under(i), anchor: 'middle' as const });
		if (shown.length === labels.length || shown.length < 2) return shown.map(middle);
		const clear = shown
			.slice(1, -1)
			.filter(
				(i) => under(i) - span / 2 >= plot.left + span && under(i) + span / 2 <= plot.right - span
			);
		return [
			{ i: shown[0], x: plot.left, anchor: 'start' as const },
			...clear.map(middle),
			{ i: shown.at(-1)!, x: plot.right, anchor: 'end' as const }
		];
	});

	/** A bar from the baseline to its value: square at the baseline, rounded at the data end. */
	function bar(i: number, s: number, value: number): string {
		const left = plot.left + band * i + (band - group) / 2 + s * (thick + GAP);
		const base = y(0);
		const end = y(value);
		const r = Math.min(4, thick / 2, Math.abs(end - base));
		const up = end <= base;
		const turn = up ? r : -r;
		return (
			`M${left} ${base}V${end + turn}` +
			`Q${left} ${end} ${left + r} ${end}H${left + thick - r}` +
			`Q${left + thick} ${end} ${left + thick} ${end + turn}V${base}Z`
		);
	}

	function point(event: PointerEvent) {
		if (labels.length === 0 || band <= 0) return;
		const i = Math.floor((event.offsetX - plot.left) / band);
		at = i >= 0 && i < labels.length ? i : null;
	}
</script>

{#if series.length > 1}<ChartLegend {series} {text} />{/if}
<div
	class="chart"
	bind:clientWidth={width}
	style:height="{height}px"
	style:--chart-text={text ? `${text}px` : undefined}
>
	{#if width > 0}
		<svg
			{width}
			{height}
			role="img"
			aria-label={label}
			data-moves={moves.current || undefined}
			onpointermove={point}
			onpointerleave={() => (at = null)}
		>
			{#if at !== null}
				<rect
					class="over"
					x={plot.left + band * at}
					y={plot.top}
					width={band}
					height={plot.bottom - plot.top}
					rx="6"
				/>
			{/if}
			{#each scale.ticks as t (t)}
				<line
					class="rule"
					class:base={t === 0}
					x1={plot.left}
					x2={plot.right}
					y1={y(t)}
					y2={y(t)}
				/>
				<text class="tick" x={plot.left - 8} y={y(t)} dy="0.32em" text-anchor="end">{tick(t)}</text>
			{/each}
			{#each placed as mark (mark.i)}
				<text
					class="tick"
					x={mark.x}
					y={height - (text ? text * 0.35 : 6)}
					text-anchor={mark.anchor}>{fitLabel(labels[mark.i], span, text)}</text
				>
			{/each}
			{#each series as one, s (s)}
				{#each one.values as value, i (i)}
					{#if value !== null && value !== 0}
						<path d={bar(i, s, value)} style:fill="var(--chart-{s + 1})" />
					{/if}
				{/each}
			{/each}
		</svg>
		{#if at !== null}
			<ChartTooltip
				label={labels[at]}
				x={plot.left + band * (at + 0.5) + group / 2}
				{width}
				rows={series.flatMap((one, s) =>
					one.values[at!] === null
						? []
						: [
								{
									name: one.name,
									value: formatValue(one.values[at!]!, locale),
									color: `var(--chart-${s + 1})`
								}
							]
				)}
			/>
		{/if}
	{/if}
</div>

<style>
	.chart {
		position: relative;
		min-width: 0;
	}
	svg {
		display: block;
		overflow: visible;
		touch-action: pan-y;
	}
	/* Every bar is drawn with the same strokes, so one goes over into its next self. */
	svg[data-moves] path {
		transition: d var(--dur-base) var(--ease-settle);
	}
	@media (prefers-reduced-motion: reduce) {
		svg[data-moves] path {
			transition: none;
		}
	}
	.rule {
		stroke: var(--cream-edge);
		stroke-width: 1;
	}
	.rule.base {
		stroke: var(--cream-ink3);
	}
	.over {
		fill: var(--cream-recess);
	}
	.tick {
		fill: var(--cream-ink3);
		font-size: var(--chart-text, var(--text-caption));
		font-variant-numeric: tabular-nums;
	}
</style>
