<script lang="ts">
	import type { Snippet } from 'svelte';
	import FileDashed from 'phosphor-svelte/lib/FileDashed';
	import LoadError from '#lib/components/load-error.svelte';
	import { ago, codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Empty,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import Bar from '../components/bar.svelte';
	import { usePlace } from '../place.svelte.js';
	import PanelKeys from '../components/panel-keys.svelte';
	import TileName from '../components/tile-name.svelte';
	import PresentPeople from '#lib/components/present-people.svelte';
	import ShareKey from '#lib/share/share-key.svelte';
	import type { LiveView } from './use-live.svelte.js';

	/**
	 * The frame every tile's screen shares (a document, a sheet, a board). The kind's own screen
	 * is the content and begins at the top; at most the kind's tools for working on it stand
	 * above it, flat (the kind draws them, `tools`, or the frame draws its few keys, `actions`).
	 * Under it, slim, the bar: where the tile sits and its name (a right-click on it opens the
	 * tile menu, a double click renames it), one quiet line of state (not saved, waiting,
	 * saving; else who changed it last), who else is here, and the keys of the panel beside the
	 * tile (Comments, History, Info). Everything else one does with the tile as a whole is in
	 * the tile menu, and the kind offers its ways to export there (offerExport). And the states
	 * before there is something to work on. `heading`: false when the content carries the tile's
	 * heading itself (a document's paper). `head`: the content begins with a row of the kind's
	 * tools that it draws itself (a sheet, a board); a kind with no tools at its top gets a
	 * row's room there while the rail is hidden, for the key that shows it, so that key never
	 * lies on the tile. `skeleton`: the kind's own placeholder while the tile is on its way, in
	 * the shape of what will stand there (a kanban's columns); without it, one plain bar.
	 *
	 * @example
	 * <LiveFrame {live} errorTitle="The board didn’t load" contentErrorTitle="The shapes didn’t load">
	 *   <Canvas … />
	 * </LiveFrame>
	 */
	let {
		live,
		errorTitle,
		contentErrorTitle,
		actions,
		tools,
		head = false,
		heading = true,
		skeleton,
		children
	}: {
		live: LiveView;
		/** Said when the artifact itself could not be read. */
		errorTitle: string;
		/** Said when the artifact is there but its content could not be read. */
		contentErrorTitle: string;
		/** The kind's own keys (TileAction), in a row at the top, for a kind without `tools`. */
		actions?: Snippet;
		/** The kind's tools for working on the tile, flat above its screen (a document's formats). */
		tools?: Snippet;
		/** The content begins with its own row of tools (which leaves room for the rail's key). */
		head?: boolean;
		heading?: boolean;
		/** Drawn in the content's place while it loads, instead of the frame's one plain bar. */
		skeleton?: Snippet;
		children: Snippet;
	} = $props();

	const code = $derived(live.error ? codeOf(live.error) : undefined);
	const changed = $derived.by(() => {
		const head = live.head;
		if (!head) return undefined;
		const when = ago(head.updatedAt);
		return head.changedBy
			? m.live_changed_by({ name: head.changedBy.name, when })
			: m.live_changed({ when });
	});
	// Someone who writes is saved every few words, and between two saves everything is saved for a
	// moment. The line waits until it stays so, or it would switch with every save, and a screen
	// reader would say each one.
	const REST_MS = 800;
	let saving = $state(false);
	$effect(() => {
		if (live.status === 'saving') {
			saving = true;
			return;
		}
		const rest = setTimeout(() => (saving = false), REST_MS);
		return () => clearTimeout(rest);
	});
	/** Why a save was refused, in words: what happened, then what to do. */
	const failureText = $derived(
		live.failure && live.failure !== 'unknown' ? errorText(live.failure) : m.live_failed_hint()
	);
	const place = usePlace();
	const trail = $derived(place.trail);
</script>

<svelte:head
	><title>{live.head ? `${live.head.title} · ${m.brand()}` : m.brand()}</title></svelte:head
>

{#snippet placeholder()}
	{#if skeleton}{@render skeleton()}{:else}<Skeleton class="size-full rounded-none" />{/if}
{/snippet}

{#if live.loading}
	<!-- loading: the content's place, and the bar's name under it -->
	<div class="body" aria-hidden="true">{@render placeholder()}</div>
	<Bar {trail} loading />
{:else if code === 'artifact_not_found'}
	<!-- not found (or not in the viewer's workspace, which looks the same): the body says so -->
	<div class="stage grow">
		<Empty role="status" class="py-12">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><FileDashed aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{m.artifact_missing_title()}</EmptyTitle>
				<EmptyDescription>{m.artifact_missing_body()}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	</div>
	<Bar {trail} />
{:else if live.error || !live.head}
	<!-- error: the tile itself could not be read; the body says so -->
	<div class="stage grow">
		<LoadError title={errorTitle} description={errorText(code)} />
	</div>
	<Bar {trail} />
{:else}
	{#snippet bar()}
		<Bar {trail} title={live.head!.title} {heading}>
			{#snippet name()}<TileName title={live.head!.title} />{/snippet}
			{#snippet status()}
				<!-- one line of state: what needs attention wins, else who changed it last (which also
		     says it is saved) -->
				{#if live.status === 'failed'}
					<!-- not saved: the changes are still on this screen; the way out is right here, the
			     reason in the band below (the bar has no room for a sentence on a narrow window) -->
					<span class="status strong" data-attention>{m.live_failed()}</span>
					<Button size="xs" variant="secondary" onclick={() => live.retry()}
						>{m.action_retry()}</Button
					>
				{:else if live.stalled}
					<!-- waiting: no connection; the write goes through when it is back -->
					<span class="status strong" data-attention role="status">{m.live_stalled()}</span>
				{:else}
					<span class="status" role="status">{saving ? m.live_saving() : changed}</span>
				{/if}
			{/snippet}
			<!-- who else is here, then the keys of the panel beside the tile -->
			<PresentPeople people={live.presence.people} />
			<ShareKey tile={live.head!} />
			<PanelKeys />
		</Bar>
	{/snippet}
	{@render tools?.()}
	{#if actions}
		<!-- the kind's own keys (TileAction), where it has no row of tools of its own -->
		<div class="own">{@render actions()}</div>
	{:else if !tools && !head}
		<!-- no tools at the top: the hidden rail's key gets a row there (no height otherwise) -->
		<div class="lead" aria-hidden="true"></div>
	{/if}
	{#if live.status === 'failed'}
		<!-- not saved, in words: what happened, then what to do. The app speaking, on the thing
		     it is about; it goes away with the next save that goes through. -->
		<p class="refused" role="alert">{failureText}</p>
	{/if}
	{#if live.contentError && !live.loaded}
		<!-- error: the head is there but the content is not; nothing to work on yet -->
		<div class="stage grow">
			<LoadError title={contentErrorTitle} description={errorText(codeOf(live.contentError))} />
		</div>
	{:else if !live.loaded}
		<!-- loading: the content is on its way -->
		<div class="body" aria-hidden="true">{@render placeholder()}</div>
	{:else}
		<!-- data: the kind's own screen. It takes the plain keys typed into it (a cell's words, a
		     canvas tool's letter), so the app's letter shortcuts stay out (shortcuts.svelte.ts). -->
		<div class="body" data-editor-owner>{@render children()}</div>
	{/if}
	{@render bar()}
{/if}

<style>
	.body {
		position: relative;
		flex: 1;
		min-height: 0;
	}
	.lead {
		flex: none;
		height: var(--screen-lead-row, 0px);
	}
	/* The kind's own keys, flat on the view's ground like any kind's row of tools. */
	.own {
		flex: none;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 4px 12px 4px calc(12px + var(--screen-lead, 0px));
	}
	.stage {
		padding: 28px 30px 96px;
	}
	/* Where the stage is all there is above the bar, it takes the room, so the bar is at the foot. */
	.stage.grow {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
	.status {
		min-width: 0;
		overflow: hidden;
		color: var(--cream-ink3);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.status.strong {
		color: var(--cream-ink);
		font-weight: 600;
	}
	.refused {
		flex: none;
		margin: 0;
		padding: 8px 24px;
		background: var(--butter-surface);
		border-bottom: 1px solid var(--butter-edge);
		color: var(--butter-ink);
		font-size: var(--text-label);
	}
</style>
