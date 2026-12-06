<script lang="ts">
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import FileArrowDown from 'phosphor-svelte/lib/FileArrowDown';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import type { ActionWay } from '#lib/screen-actions.js';

	/**
	 * Download: the ways the tile's screen can save it (`ways`) and, where it is of use to a
	 * person, the copy's own file (`file`, its name there). One way is the key itself.
	 */
	let { href, ways, file }: { href: string; ways: ActionWay[]; file?: string } = $props();

	const all = $derived<ActionWay[]>([
		...ways,
		...(file
			? [
					{
						id: 'file',
						label: file,
						icon: FileArrowDown,
						// The answer is a download: the page stays where it is.
						run: () => location.assign(href)
					}
				]
			: [])
	]);
	const KEY = 'max-sm:w-full';
</script>

{#snippet face()}
	<DownloadSimple aria-hidden="true" />{m.action_download()}
{/snippet}

{#if all.length === 1}
	<Button size="sm" variant="primary" class={KEY} onclick={all[0].run} title={all[0].label}>
		{@render face()}
	</Button>
{:else if all.length > 1}
	<DropdownMenu>
		<DropdownMenuTrigger>
			{#snippet child({ props })}
				<Button {...props} size="sm" variant="primary" class={KEY}>{@render face()}</Button>
			{/snippet}
		</DropdownMenuTrigger>
		<DropdownMenuContent side="bottom" align="end">
			{#each all as way (way.id)}
				<DropdownMenuItem onSelect={way.run}>
					{#if way.icon}<way.icon aria-hidden="true" />{/if}{way.label}
				</DropdownMenuItem>
			{/each}
		</DropdownMenuContent>
	</DropdownMenu>
{/if}
