<script lang="ts">
	import type { ColorName } from '@klementine/svelte-draw';

	/**
	 * A colour's dot, in the board's tool row and its style panel: one of the engine's shape
	 * colours by name, or the ink at an `opacity` for the opacity row. The colours are the
	 * canvas's own (`--kd-*`), so a dot only shows inside the canvas's root.
	 *
	 * @example
	 * <Swatch color="red" />
	 */
	let { color, opacity }: { color?: ColorName; opacity?: number } = $props();
</script>

<span
	data-slot="swatch"
	class={['swatch', opacity !== undefined && 'faint']}
	data-color={color}
	style:opacity
	aria-hidden="true"
></span>

<style>
	.swatch {
		width: 14px;
		height: 14px;
		border-radius: 50%;
		background: var(--kd-ink);
		box-shadow: 0 0 0 1.5px var(--layer, var(--canvas-ground));
	}
	.swatch[data-color='grey'] {
		background: var(--kd-grey);
	}
	.swatch[data-color='red'] {
		background: var(--kd-red);
	}
	.swatch[data-color='yellow'] {
		background: var(--kd-yellow);
	}
	.swatch[data-color='green'] {
		background: var(--kd-green);
	}
	.swatch[data-color='blue'] {
		background: var(--kd-blue);
	}
	.swatch[data-color='violet'] {
		background: var(--kd-violet);
	}
	.swatch[data-color='white'] {
		background: var(--kd-white);
	}
	.swatch[data-color='light-red'] {
		background: var(--kd-light-red);
	}
	.swatch[data-color='light-green'] {
		background: var(--kd-light-green);
	}
	.swatch[data-color='light-blue'] {
		background: var(--kd-light-blue);
	}
	.swatch[data-color='light-violet'] {
		background: var(--kd-light-violet);
	}
	/* The opacity row: a smaller dot of ink, as faint as its choice. */
	.faint {
		width: 10px;
		height: 10px;
		box-shadow: none;
	}
</style>
