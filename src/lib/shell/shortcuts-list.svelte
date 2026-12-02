<script lang="ts">
	import { getHotkeyRegistrations, type HotkeyRegistrationView } from '@tanstack/svelte-hotkeys';
	import { Kbd } from '#lib/registry/ui/kbd/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { keyCaps } from './key-caps.js';

	/**
	 * Everything the app registered (`createShortcuts`), grouped under its headings, each with
	 * its key caps: the body of the `?` sheet and of Settings › Keyboard shortcuts. `id` keeps
	 * the headings' ids apart where two lists could be on the page.
	 */
	let { id = 'shortcuts' }: { id?: string } = $props();

	const registrations = getHotkeyRegistrations();
	// The sections, in the order the groups first appear; a shortcut without a name is hidden.
	const groups = $derived.by(() => {
		const sections: { group: string; entries: { name: string; view: HotkeyRegistrationView }[] }[] =
			[];
		for (const view of registrations.hotkeys) {
			const name = view.options.meta?.name;
			if (!name) continue;
			const group = view.options.meta?.group ?? m.shortcuts_general();
			const section = sections.find((s) => s.group === group);
			if (section) section.entries.push({ name, view });
			else sections.push({ group, entries: [{ name, view }] });
		}
		return sections;
	});
</script>

{#each groups as { group, entries }, n (group)}
	<section class="flex flex-col gap-1" aria-labelledby="{id}-{n}">
		<h3 id="{id}-{n}" class="mb-1 text-label font-semibold text-cream-ink-3">{group}</h3>
		<dl class="flex flex-col">
			{#each entries as { name, view } (view.id)}
				<div class="flex min-h-9 items-center gap-4">
					<dt class="flex-1 text-body text-cream-ink">{name}</dt>
					<dd class="flex items-center gap-1">
						{#each keyCaps(view.hotkey) as caps, i (i)}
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
