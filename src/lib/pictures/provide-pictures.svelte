<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { providePictures } from './src.js';

	/**
	 * Around a screen that shows a copy: the pictures the copy brought along (`data:` addresses, by
	 * name) are the ones it shows, whatever kind it is.
	 */
	let { pictures = {}, children }: { pictures?: Record<string, string>; children: Snippet } =
		$props();

	providePictures(untrack(() => pictures));
</script>

{@render children()}
