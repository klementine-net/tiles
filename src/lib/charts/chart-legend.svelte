<script lang="ts">
	import type { Series } from './scale.js';

	/**
	 * Which colour is which series: a swatch and the name, in the order the series are drawn.
	 * A chart with two or more series always carries it, so nobody has to match colours alone.
	 */
	let {
		series,
		mark = 'bar',
		text
	}: {
		series: Series[];
		mark?: 'bar' | 'line';
		/** The size of its words in px, where the chart is drawn large. Default: the caption's. */
		text?: number;
	} = $props();
</script>

<ul
	class="legend"
	style:font-size={text ? `${text}px` : undefined}
	style:--swatch={text ? `${text * 0.7}px` : undefined}
>
	{#each series as one, i (i)}
		<li>
			<span class="swatch" data-mark={mark} style:background="var(--chart-{i + 1})"></span>
			{one.name}
		</li>
	{/each}
</ul>

<style>
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		margin: 0 0 8px;
		padding: 0;
		list-style: none;
		color: var(--cream-ink2);
		font-size: var(--text-caption);
		line-height: 1.4;
	}
	li {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}
	.swatch {
		flex: none;
		width: var(--swatch, 10px);
		height: var(--swatch, 10px);
		border-radius: 3px;
	}
	.swatch[data-mark='line'] {
		width: calc(var(--swatch, 10px) * 1.4);
		height: 3px;
		border-radius: 2px;
	}
</style>
