<script lang="ts">
	import { onMount } from 'svelte';
	import KlementineFace from '#lib/components/klementine-face.svelte';
	import { greetingFor, type DayPart } from '#lib/greeting.js';
	import { m } from '#lib/paraglide/messages.js';
	import PageTitle from './page-title.svelte';

	/**
	 * Home's greeting: a line that follows the time of day on the person's own clock, the
	 * same all day and another tomorrow (#lib/greeting.ts picks, the words are the messages').
	 * It is Home's heading (page-title.svelte). A line whose words carry a break is said in two
	 * beats, each on its own line (a set-up, then its turn); every language sets its own.
	 *
	 * The clock is the browser's, so the line comes once the page runs. Until then its room is
	 * held: two lines high whatever the day's line, and the face's place beside it, so the page
	 * under it never moves, neither when the line arrives nor from one day's line to the next.
	 * Before the line stands Klementine's face, the product family's mark;
	 * it shows with the line.
	 */
	const WORDS: Record<DayPart, (() => string)[]> = {
		morning: [m.greeting_morning_1, m.greeting_morning_2, m.greeting_morning_3],
		afternoon: [m.greeting_afternoon_1, m.greeting_afternoon_2, m.greeting_afternoon_3],
		evening: [m.greeting_evening_1, m.greeting_evening_2, m.greeting_evening_3],
		night: [m.greeting_night_1, m.greeting_night_2, m.greeting_night_3]
	};

	let line = $state('');
	// Each beat but the last ends in a space, so the heading still reads as one sentence.
	const beats = $derived(
		line.split('\n').map((beat, i, all) => (i < all.length - 1 ? `${beat} ` : beat))
	);

	onMount(() => {
		const say = () => {
			const { part, line: n } = greetingFor(new Date());
			line = WORDS[part][n]();
		};
		say();
		// Home left open into the evening greets the evening when it is looked at again.
		const seen = () => !document.hidden && say();
		document.addEventListener('visibilitychange', seen);
		window.addEventListener('focus', seen);
		return () => {
			document.removeEventListener('visibilitychange', seen);
			window.removeEventListener('focus', seen);
		};
	});
</script>

{#snippet face()}<span class="face" data-here={line ? '' : undefined}><KlementineFace /></span
	>{/snippet}

<PageTitle lead={face}>
	<span class="said"
		>{#each beats as beat, i (i)}<span>{beat || '\u00a0'}</span>{/each}</span
	>
</PageTitle>

<style>
	.said {
		display: grid;
		align-content: center;
		min-height: calc(2 * var(--type-display-leading));
	}
	/* A phone's width: the headline step, at which every line of both languages fits in two.
	   At the display size the longest break into three, and the room would grow on their day. */
	@media (max-width: 560px) {
		.said {
			min-height: calc(2 * var(--type-headline-leading));
			font-size: var(--type-headline);
			line-height: var(--type-headline-leading);
			letter-spacing: -0.03em;
		}
	}
	.face {
		display: flex;
		visibility: hidden;
	}
	.face[data-here] {
		visibility: visible;
	}
</style>
