<script lang="ts">
	import { cn } from '#lib/utils.js';

	/**
	 * Klementine's face, the mark of the product family Tiles belongs to: her orange circle
	 * with two ink eyes and a small smile, as she looks at rest. The only orange in the app,
	 * and only ever her. It says nothing to a screen reader: where it stands, the words beside
	 * it carry the meaning. Sized by `class` (a `size-*`), 40px unless told otherwise.
	 *
	 * Her rules: never whites, highlights, blush, texture or a leaf, and her circle holds still.
	 *
	 * @example
	 * <KlementineFace class="size-9" />
	 */
	let { class: className }: { class?: string } = $props();

	// One eye, drawn round its own middle; the two stand 72 apart.
	const EYE =
		'M -3.24 -22 L 3.24 -22 Q 18.36 -22 18.36 -6.88 L 18.36 15.2 Q 18.36 22 11.56 14.03 Q 0 3.57 -11.56 14.03 Q -18.36 22 -18.36 15.2 L -18.36 -6.88 Q -18.36 -22 -3.24 -22 Z';
</script>

<svg
	viewBox="65 70 270 270"
	class={cn('size-10 shrink-0', className)}
	data-slot="klementine-face"
	aria-hidden="true"
>
	<circle cx="200" cy="205" r="135" class="fill-clementine" />
	<g class="fill-on-clementine">
		<path d={EYE} transform="translate(164 190)" />
		<path d={EYE} transform="translate(236 190)" />
	</g>
	<path
		d="M -14.3 0 Q 0 11.44 14.3 0"
		transform="translate(200 240)"
		fill="none"
		class="stroke-on-clementine"
		stroke-width="9"
		stroke-linecap="round"
	/>
</svg>
