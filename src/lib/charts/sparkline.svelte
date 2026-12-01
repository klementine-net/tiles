<script lang="ts">
	import { along, linePath, loneValues, niceScale } from './scale.js';

	/**
	 * The small line beside a number: how it got here. Quiet (the palette's stone), with the
	 * latest value's dot in ink. No axes and no pointer: the number says what matters.
	 */
	let { values, height = 36 }: { values: (number | null)[]; height?: number } = $props();

	let width = $state(0);
	const scale = $derived(niceScale(values));
	const x = (i: number) =>
		values.length <= 1 ? width / 2 : 5 + (i * (width - 10)) / (values.length - 1);
	const y = (value: number) => height - 5 - along(scale, value) * (height - 10);
	const path = $derived(linePath(values.map((v, i) => (v === null ? null : { x: x(i), y: y(v) }))));
	const end = $derived(values.findLastIndex((v) => v !== null));
</script>

<div class="spark" bind:clientWidth={width} style:height="{height}px" aria-hidden="true">
	{#if width > 0}
		<svg {width} {height}>
			<path d={path} />
			{#each loneValues(values) as i (i)}<circle
					class="lone"
					cx={x(i)}
					cy={y(values[i]!)}
					r="2"
				/>{/each}
			{#if end >= 0}<circle cx={x(end)} cy={y(values[end]!)} r="4" />{/if}
		</svg>
	{/if}
</div>

<style>
	.spark {
		min-width: 0;
	}
	svg {
		display: block;
		overflow: visible;
	}
	path {
		fill: none;
		stroke: var(--chart-4);
		stroke-width: 2;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	circle.lone {
		fill: var(--chart-4);
		stroke: none;
	}
	circle {
		fill: var(--chart-1);
		stroke: var(--chart-surface, var(--surface));
		stroke-width: 2;
	}
</style>
