<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Id } from '#convex/_generated/dataModel.js';
	import {
		TileActions,
		TileContext,
		TileMenu,
		TileRename,
		type MenuFailure
	} from '#lib/components/tile-menu/index.js';
	import { ago } from '#lib/i18n.js';
	import { KIND, type Kind } from '#lib/kinds/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Item,
		ItemActions,
		ItemContent,
		ItemDescription,
		ItemFooter,
		ItemMedia,
		ItemTitle
	} from '#lib/registry/ui/item/index.js';
	import { Middot } from '#lib/registry/ui/middot/index.js';
	import { startTileDrag } from '#lib/tile-drag.js';

	/**
	 * One artifact in a list: its kind's glyph, its title (the link to it), where and when, and
	 * its menu at the end (⋯, and a right-click anywhere on the row: the tile menu). An action from
	 * the menu that fails says so on this row, with the retry.
	 * The row can be dragged onto a project or the Trash in the rail (rail-drop).
	 */
	let {
		artifact,
		workspaceId,
		project
	}: {
		artifact: {
			id: Id<'artifacts'>;
			kind: Kind;
			title: string;
			projectId?: Id<'projects'>;
			openNoteCount: number;
			updatedAt: number;
		};
		workspaceId: Id<'workspaces'>;
		/** The name of the project it is filed in, where the list spans projects. */
		project?: string;
	} = $props();

	const Icon = $derived(KIND[artifact.kind].icon);
	const href = $derived(resolve('/(member)/a/[id]', { id: artifact.id }));
	let failure = $state<MenuFailure | null>(null);
	let dots = $state<HTMLButtonElement | null>(null);
	const tile = new TileActions(() => ({ ...artifact, workspaceId, template: false }), {
		onfailure: (f) => (failure = f)
	});
	const notes = $derived(
		artifact.openNoteCount === 1
			? m.notes_open_one()
			: m.notes_open_other({ count: artifact.openNoteCount })
	);
</script>

<TileContext {tile}>
	{#snippet children(props)}
		<Item {...props} class="row">
			<ItemMedia variant="icon"><Icon aria-hidden="true" /></ItemMedia>
			<ItemContent>
				<ItemTitle>
					<a
						class="link"
						{href}
						ondragstart={(e) =>
							startTileDrag(
								e,
								{ id: artifact.id, title: artifact.title, projectId: artifact.projectId },
								href
							)}>{artifact.title}</a
					>
				</ItemTitle>
				<!-- no spaces between the parts: the dot brings its own -->
				<ItemDescription
					>{KIND[artifact.kind].name()}{#if project}<Middot
						/>{project}{/if}{#if artifact.openNoteCount > 0}<Middot />{notes}{/if}<Middot />{ago(
						artifact.updatedAt
					)}</ItemDescription
				>
			</ItemContent>
			<ItemActions class="actions">
				<TileMenu {tile} bind:ref={dots} />
			</ItemActions>
			{#if failure}
				<!-- this row's action failed: what happened, and the way to run it again -->
				<ItemFooter class="actions" role="alert">
					<span class="text-caption text-danger-ink">{failure.text}</span>
					<Button size="xs" variant="secondary" onclick={failure.retry}>{m.action_retry()}</Button>
				</ItemFooter>
			{/if}
		</Item>
	{/snippet}
</TileContext>
<TileRename {tile} returnFocus={() => dots} />

<style>
	/* The title is the row's link: its hit area is the whole row, under the menu. */
	:global(.row) {
		position: relative;
	}
	:global(.row:has(.link:hover)) {
		background: var(--item-hover);
	}
	.link {
		color: inherit;
		text-decoration: none;
	}
	.link::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}
	.link:focus-visible {
		outline: none;
	}
	.link:focus-visible::after {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	:global(.row .actions) {
		position: relative;
		z-index: 1;
	}
</style>
