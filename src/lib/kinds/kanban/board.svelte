<script lang="ts">
	import type { Snippet } from 'svelte';
	import {
		Kanban,
		type ColumnRecord,
		type Editor,
		type KanbanLabels
	} from '@klementine/svelte-board';
	import '@klementine/svelte-board/board.css';
	import { m } from '#lib/paraglide/messages.js';
	import { toTheme } from '#lib/shell/appearance.js';

	/**
	 * The engine's board as a kanban shows it: in the app's words and colours, light or dark with
	 * the app. `footer` stands under a column's cards (the kind's own keys for that column),
	 * `empty` in the columns' place while there is none. Fills its parent.
	 */
	let {
		editor,
		label,
		footer,
		empty
	}: {
		editor: Editor;
		/** The kanban's name, for assistive technology. */
		label: string;
		footer?: Snippet<[ColumnRecord]>;
		empty?: Snippet;
	} = $props();

	/** What the board says, in the app's language. */
	const labels: KanbanLabels = {
		fold: (column) => m.kanban_fold({ column }),
		open: (column, cards) =>
			cards === 1 ? m.kanban_open_one({ column }) : m.kanban_open_many({ column, count: cards }),
		empty: m.kanban_no_cards(),
		keys: m.kanban_keys(),
		pickedUp: (card, column) => m.kanban_picked_up({ card, column }),
		over: (card, column, position, total) => m.kanban_over({ card, column, position, total }),
		back: (card) => m.kanban_back({ card }),
		dropped: (card, column, position, total) => m.kanban_dropped({ card, column, position, total }),
		refused: (card, column) => m.kanban_refused({ card, column }),
		cancelled: (card) => m.kanban_cancelled({ card })
	};

	// Light or dark with the app: the appearance the person chose, and the system's while they
	// chose none. Every colour the board draws with is set from the theme below, which follows
	// the same two; this is for whatever the engine colours by itself.
	let scheme = $state<'light' | 'dark' | 'auto'>('auto');
	$effect(() => {
		const read = () => {
			const theme = toTheme(document.documentElement.dataset.theme);
			scheme = theme === 'system' ? 'auto' : theme;
		};
		read();
		const watcher = new MutationObserver(read);
		watcher.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme']
		});
		return () => watcher.disconnect();
	});
</script>

<div class="kanban"><Kanban {editor} {label} {labels} {scheme} {footer} {empty} /></div>

<style>
	.kanban {
		flex: 1;
		min-width: 0;
		min-height: 0;
	}
	/* The board is the engine's, in the app's look: what it takes from the page around it is
	   its own properties, set here from the theme's tokens. A column is the theme's flat recess,
	   a card a surface in it, and only the card in hand has a shadow. The one place that styles
	   the engine's classes. */
	.kanban :global(.kb-root) {
		--kb-column: var(--cream-recess);
		--kb-card: var(--surface);
		--kb-ink: var(--cream-ink);
		--kb-ink-2: var(--cream-ink2);
		--kb-ink-3: var(--cream-ink3);
		--kb-line: var(--line);
		--kb-hover: var(--cream-strong);
		--kb-accent: var(--cream-ink);
		--kb-focus: var(--color-focus);
		--kb-shadow: var(--shadow-float);
		--kb-radius: var(--radius-md);
		--kb-card-radius: var(--radius-sm);
		--kb-font: var(--font-sans);
		--kb-dur-quick: var(--dur-quick);
		--kb-dur-base: var(--dur-base);
		--kb-ease-settle: var(--ease-settle);
	}
	/* Someone's name on their card is a caption of the app. */
	.kanban :global(.kb-peer-name) {
		font-size: var(--text-caption);
	}
</style>
