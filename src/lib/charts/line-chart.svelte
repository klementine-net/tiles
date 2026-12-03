<script lang="ts">
	import { getLocale } from '#lib/paraglide/runtime.js';
	import ChartLegend from './chart-legend.svelte';
	import ChartTooltip from './chart-tooltip.svelte';
	import { marksMove } from './marks-move.svelte.js';
	import {
		along,
		axisFormat,
		formatValue,
		linePath,
		loneValues,
		niceScale,
		endRoom,
		fitLabel,
		labelRoom,
		labelSpan,
		pickLabels,
		type Series
	} from './scale.js';

	/**
	 * A line chart: change along the labels (months, days), one 2px line per series in the
	 * theme's chart colours, hairline gridlines behind. The pointer shows every series' value at
	 * the nearest label. With two or more series it carries a legend. At most four series: the
	 * palette is never cycled, so fold more before handing them in.
	 *
	 * @example
	 * <LineChart label="Visits by month" labels={['Jan', 'Feb']} series={[{ name: 'Visits', values: [120, 180] }]} />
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

	const scale = $derived(niceScale(series.flatMap((one) => one.values)));
	const tick = $derived(axisFormat(scale, locale));
	// Room for the widest tick, in the caption's size.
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
	const x = (i: number) =>
		labels.length <= 1
			? (plot.left + plot.right) / 2
			: plot.left + (i * (plot.right - plot.left)) / (labels.length - 1);
	const y = (value: number) => plot.bottom - along(scale, value) * (plot.bottom - plot.top);
	const step = $derived((plot.right - plot.left) / Math.max(1, labels.length - 1));
	// The first and the last are written inwards from the plot's ends, so they need more.
	const shown = $derived(pickLabels(labels.length, step, room, endRoom(labels, room, text)));
	const span = $derived(labelSpan(shown, step, plot.right - plot.left, true));
	const lines = $derived(
		series.map((one) => ({
			path: linePath(one.values.map((v, i) => (v === null ? null : { x: x(i), y: y(v) }))),
			// Where the line ends: its last value gets the dot.
			end: one.values.findLastIndex((v) => v !== null)
		}))
	);

	function point(event: PointerEvent) {
		if (labels.length === 0) return;
		const span = plot.right - plot.left;
		const share = span <= 0 ? 0 : (event.offsetX - plot.left) / span;
		at = Math.min(labels.length - 1, Math.max(0, Math.round(share * (labels.length - 1))));
	}
</script>

{#if series.length > 1}<ChartLegend {series} {text} mark="line" />{/if}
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
			{#each scale.ticks as t (t)}
				<line class="rule" x1={plot.left} x2={plot.right} y1={y(t)} y2={y(t)} />
				<text class="tick" x={plot.left - 8} y={y(t)} dy="0.32em" text-anchor="end">{tick(t)}</text>
			{/each}
			{#each shown as i (i)}
				<text
					class="tick"
					x={x(i)}
					y={height - (text ? text * 0.35 : 6)}
					text-anchor={labels.length === 1
						? 'middle'
						: i === 0
							? 'start'
							: i === labels.length - 1
								? 'end'
								: 'middle'}>{fitLabel(labels[i], span, text)}</text
				>
			{/each}
			{#if at !== null}<line
					class="cross"
					x1={x(at)}
					x2={x(at)}
					y1={plot.top}
					y2={plot.bottom}
				/>{/if}
			{#each series as one, s (s)}
				<path class="line" d={lines[s].path} style:stroke="var(--chart-{s + 1})" />
				{#each loneValues(one.values) as i (i)}
					<circle
						class="dot"
						cx={x(i)}
						cy={y(one.values[i]!)}
						r="3"
						style:fill="var(--chart-{s + 1})"
					/>
				{/each}
				{#if lines[s].end >= 0 && at === null}
					<circle
						class="dot"
						cx={x(lines[s].end)}
						cy={y(one.values[lines[s].end]!)}
						r="4"
						style:fill="var(--chart-{s + 1})"
					/>
				{/if}
				{#if at !== null && one.values[at] !== null}
					<circle
						class="dot"
						cx={x(at)}
						cy={y(one.values[at]!)}
						r="4"
						style:fill="var(--chart-{s + 1})"
					/>
				{/if}
			{/each}
		</svg>
		{#if at !== null}
			<ChartTooltip
				label={labels[at]}
				x={x(at)}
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
	.rule {
		stroke: var(--cream-edge);
		stroke-width: 1;
	}
	.cross {
		stroke: var(--cream-ink3);
		stroke-width: 1;
	}
	.tick {
		fill: var(--cream-ink3);
		font-size: var(--chart-text, var(--text-caption));
		font-variant-numeric: tabular-nums;
	}
	/* With as many points as before, a line goes over into its next self, its dots with it. */
	svg[data-moves] :is(.line, .dot) {
		transition:
			d var(--dur-base) var(--ease-settle),
			cx var(--dur-base) var(--ease-settle),
			cy var(--dur-base) var(--ease-settle);
	}
	@media (prefers-reduced-motion: reduce) {
		svg[data-moves] :is(.line, .dot) {
			transition: none;
		}
	}
	.line {
		fill: none;
		stroke-width: 2;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	/* The dot's ring is the card's surface, so it reads where it crosses a line. */
	.dot {
		stroke: var(--chart-surface, var(--surface));
		stroke-width: 2;
	}
</style>
