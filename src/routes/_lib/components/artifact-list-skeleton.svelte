<script lang="ts">
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
</script>

<!-- The list's geometry while it loads: three rows of a tile, a title and a meta line. -->
<div class="flex flex-col" aria-hidden="true">
	{#each [0, 1, 2] as i (i)}
		<div class="flex min-h-16 items-center gap-4 py-2.5">
			<Skeleton class="size-10 rounded-sm" />
			<div class="flex flex-1 flex-col gap-2">
				<Skeleton class="h-4 w-1/2" />
				<Skeleton class="h-3 w-1/4" />
			</div>
		</div>
	{/each}
</div>
