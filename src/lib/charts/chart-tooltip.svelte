<script lang="ts">
	/**
	 * What the pointer is on: the row's label and each series' value there, beside the mark. It
	 * flips to the other side near the right edge, and it never takes the pointer.
	 */
	let {
		label,
		rows,
		x,
		width
	}: {
		label: string;
		rows: { name: string; value: string; color: string }[];
		/** Where the mark is, in px from the chart's left edge. */
		x: number;
		/** The chart's width, to know which side has room. */
		width: number;
	} = $props();

	const flip = $derived(x > width * 0.6);
</script>

<div
	class="tip"
	style:left={flip ? undefined : `${x + 12}px`}
	style:right={flip ? `${width - x + 12}px` : undefined}
>
	{#if label}<p class="label">{label}</p>{/if}
	<!-- By place: two columns may carry the same name. -->
	{#each rows as row, r (r)}
		<p class="row">
			<span class="swatch" style:background={row.color}></span>
			{#if rows.length > 1}<span class="name">{row.name}</span>{/if}
			<span class="value">{row.value}</span>
		</p>
	{/each}
</div>

<style>
	.tip {
		position: absolute;
		top: 4px;
		z-index: 1;
		max-width: 14rem;
		padding: 8px 10px;
		border-radius: 10px;
		background: var(--surface);
		box-shadow: var(--shadow-float);
		color: var(--cream-ink);
		font-size: var(--text-caption);
		line-height: 1.4;
		pointer-events: none;
	}
	p {
		margin: 0;
	}
	.label {
		color: var(--cream-ink2);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.swatch {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 2px;
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--cream-ink2);
	}
	.value {
		margin-left: auto;
		padding-left: 10px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
</style>
