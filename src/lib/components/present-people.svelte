<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import {
		Avatar,
		AvatarFallback,
		AvatarGroup,
		AvatarGroupCount,
		AvatarImage,
		avatarInitials
	} from '#lib/registry/ui/avatar/index.js';
	import { faceStyle, type PresentPerson } from '#lib/live/presence.svelte.js';

	/**
	 * Who else is in the tile now, as faces in the bar: up to three, then „+n“, each in the
	 * person's hue (their wash, their ink), as their caret and pointer. Nobody else there:
	 * nothing at all. The group's name lists everyone for a screen reader.
	 */
	let { people }: { people: PresentPerson[] } = $props();

	const SHOWN = 3;
	const shown = $derived(people.slice(0, SHOWN));
	const more = $derived(people.length - shown.length);
</script>

{#if people.length > 0}
	<!-- each face in the person's own wash and ink, as their caret and pointer: one colour per
	     person, no ring -->
	<AvatarGroup
		aria-label={m.presence_label({ names: people.map((p) => p.name).join(', ') })}
		title={people.map((p) => p.name).join(', ')}
	>
		{#each shown as person (person.userId)}
			<Avatar size="xs" class="face" style={faceStyle(person.hue)} aria-hidden="true">
				{#if person.picture}<AvatarImage src={person.picture} alt="" />{/if}
				<AvatarFallback>{avatarInitials(person.name)}</AvatarFallback>
			</Avatar>
		{/each}
		{#if more > 0}<AvatarGroupCount size="xs" aria-hidden="true">+{more}</AvatarGroupCount>{/if}
	</AvatarGroup>
{/if}

<style>
	/* Someone who comes in is noticed, and no more than that. Who leaves is gone. */
	:global(.face) {
		transition:
			opacity var(--dur-base) var(--ease-settle),
			scale var(--dur-base) var(--ease-settle);
		@starting-style {
			opacity: 0;
			scale: 0.8;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		:global(.face) {
			transition-property: opacity;
		}
	}
</style>
