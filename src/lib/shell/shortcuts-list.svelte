<script lang="ts">
	import { Kbd } from '#lib/registry/ui/kbd/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { keyCaps } from './key-caps.js';
	import { useShortcuts, type ShortcutEntry } from './shortcuts.svelte.js';

	/**
	 * Everything the app registered (`createShortcuts`), grouped under its headings, each with
	 * its key caps: the body of the `?` sheet and of Settings › Keyboard shortcuts. `id` keeps
	 * the headings' ids apart where two lists could be on the page.
	 */
	let { id = 'shortcuts' }: { id?: string } = $props();

	const registry = useShortcuts();
	// The sections, in the order the groups first appear.
	const groups = $derived.by(() => {
		const sections: { group: string; entries: ShortcutEntry[] }[] = [];
		for (const entry of registry.entries) {
			if (entry.hidden) continue;
			const group = entry.group ?? m.shortcuts_general();
			const section = sections.find((s) => s.group === group);
			if (section) section.entries.push(entry);
			else sections.push({ group, entries: [entry] });
		}
		return sections;
	});
</script>

{#each groups as { group, entries }, n (group)}
	<section class="flex flex-col gap-1" aria-labelledby="{id}-{n}">
		<h3 id="{id}-{n}" class="mb-1 text-label font-semibold text-cream-ink-3">{group}</h3>
		<dl class="flex flex-col">
			{#each entries as entry (entry.keys + entry.label)}
				<div class="flex min-h-9 items-center gap-4">
					<dt class="flex-1 text-body text-cream-ink">{entry.label}</dt>
					<dd class="flex items-center gap-1">
						{#each keyCaps(entry.steps) as caps, i (i)}
							{#if i > 0}<span class="px-0.5 text-caption text-cream-ink-3"
									>{m.shortcuts_then()}</span
								>{/if}
							{#each caps as cap, j (j)}<Kbd>{cap}</Kbd>{/each}
						{/each}
					</dd>
				</div>
			{/each}
		</dl>
	</section>
{:else}
	<p class="text-body text-cream-ink-3">{m.shortcuts_empty()}</p>
{/each}
