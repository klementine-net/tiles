<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { useSidePanel } from '#lib/side-panel.svelte.js';
	import type { Note } from './note.js';
	import { useRoom } from './room.svelte.js';

	/**
	 * The comments on a thing, where the thing is: a small pin with the thread's number, or with
	 * how many there are. A press opens the panel beside the tile on that thread; with several,
	 * each press goes on to the next. The agent's answer waiting to be read marks the pin
	 * (`answered`). Resolved threads have no pin. The screen places it (a corner of the thing).
	 * `draft`: the place of a comment that is being written, a pin without a number that takes
	 * no press.
	 *
	 * @example
	 * <CommentPin threads={pins.get(slide.id) ?? []} />
	 * <CommentPin draft />
	 */
	let {
		threads = [],
		draft = false
	}: {
		/** The threads' first comments on this thing. */
		threads?: Note[];
		/** The comment is not sent yet. */
		draft?: boolean;
	} = $props();

	const room = useRoom();
	const panel = useSidePanel();
	const shown = $derived(
		threads.filter((t) => t.status !== 'resolved').sort((a, b) => (a.n ?? 0) - (b.n ?? 0))
	);
	const answered = $derived(shown.some((t) => t.status === 'answered'));
	const selected = $derived(shown.some((t) => t.id === room.selected));

	function press() {
		const at = shown.findIndex((t) => t.id === room.selected);
		room.select(shown[(at + 1) % shown.length].id);
		if (panel?.view !== 'comments') panel?.show('comments');
	}
</script>

{#if draft}
	<span class="pin" data-state="draft" aria-hidden="true"><span></span></span>
{:else if shown.length > 0}
	<button
		type="button"
		class="pin"
		data-state={answered ? 'answered' : 'open'}
		data-selected={selected || undefined}
		aria-label={shown.length > 1
			? m.comments_here({ count: shown.length })
			: `${m.comment_n({ n: shown[0].n ?? 0 })}: ${shown[0].text.slice(0, 60)}`}
		onclick={press}
	>
		<span>{shown.length > 1 ? `×${shown.length}` : shown[0].n}</span>
	</button>
{/if}

<style>
	/* A speech mark: round, its corner towards the thing. Ink while it waits for the agent; the
	   comments' own wash once the agent has answered and it is the person's turn. */
	.pin {
		display: grid;
		place-items: center;
		min-width: 24px;
		height: 24px;
		padding: 0 6px;
		border-radius: 12px 12px 12px 4px;
		background: var(--cream-ink);
		color: var(--canvas-ground);
		box-shadow: 0 0 0 2px var(--surface);
		font-size: 12px;
		font-weight: 600;
		line-height: 1;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}
	.pin[data-state='answered'] {
		background: var(--butter-sunk);
		color: var(--butter-ink);
	}
	/* Not sent yet: the same mark, with a dot where the number will be, and nothing to press. */
	.pin[data-state='draft'] {
		cursor: default;
	}
	.pin[data-state='draft'] > span {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: currentColor;
	}
	.pin > span {
		display: block;
		transition: scale var(--dur-quick) var(--ease-settle);
	}
	.pin:active > span {
		scale: 0.9;
		transition-duration: var(--dur-press);
	}
	.pin:is([data-selected], :focus-visible) {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	@media (prefers-reduced-motion: reduce) {
		.pin > span {
			transition: none;
		}
	}
</style>
