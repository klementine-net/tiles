<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import type { CardKind } from './model.js';

	/**
	 * A card's surface: its title at the top, and under it what it shows. `actions` stand beside
	 * the title; `head` goes on the title's row (what the pointer takes to drag the card), every
	 * other attribute on the card.
	 */
	let {
		kind,
		title,
		head,
		actions,
		children,
		...restProps
	}: Omit<HTMLAttributes<HTMLElement>, 'title'> & {
		kind: CardKind;
		title: string;
		head?: Record<string, unknown>;
		actions?: Snippet;
		children: Snippet;
	} = $props();

	const id = $props.id();
</script>

<article class="card" data-kind={kind} aria-labelledby="{id}-title" {...restProps}>
	<header data-handle={head ? '' : undefined} {...head}>
		<h2 id="{id}-title" {title}>{title}</h2>
		{@render actions?.()}
	</header>
	{@render children()}
</article>

<style>
	.card {
		--chart-surface: var(--surface);
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding: 16px 18px 18px;
		border-radius: 16px;
		background: var(--surface);
		box-shadow: var(--shadow-line);
	}
	header {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 32px;
		margin-bottom: 10px;
	}
	/* The head is what the pointer takes to drag the card to another place. */
	header[data-handle] {
		cursor: grab;
	}
	.card[data-dragging] {
		opacity: 0.4;
	}
	/* Where a dragged card would land: a line on that side of the one under the pointer. */
	.card[data-drop]::after {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		width: 2px;
		border-radius: 2px;
		background: var(--focus-ring);
	}
	.card[data-drop='before']::after {
		left: -7px;
	}
	.card[data-drop='after']::after {
		right: -7px;
	}
	h2 {
		flex: 1;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--cream-ink2);
		font-size: var(--text-label);
		font-weight: 500;
	}
	/* The menu key sits in the card's corner, a little outside the text edge. */
	header :global(.menu) {
		margin-right: -6px;
	}
	/* Under the card's body, at the foot when the row made the card taller. */
	.card > :global(.from) {
		margin: auto 0 0;
		padding-top: 12px;
		color: var(--cream-ink3);
		font-size: var(--text-caption);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.card > :global(.cut) {
		margin: 2px 0 0;
		color: var(--cream-ink3);
		font-size: var(--text-caption);
	}
</style>
