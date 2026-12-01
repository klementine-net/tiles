<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import UploadSimple from 'phosphor-svelte/lib/UploadSimple';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import ArtifactMenu from '#lib/components/artifact-menu.svelte';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { KIND, KINDS, type Kind } from '#lib/kinds/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Item,
		ItemActions,
		ItemContent,
		ItemDescription,
		ItemMedia,
		ItemTitle
	} from '#lib/registry/ui/item/index.js';
	import { Spinner } from '#lib/registry/ui/spinner/index.js';
	import { chooseFile, IMPORT_ACCEPT, importErrorText, importTile } from '../import-tile.js';
	import { startTile } from '../start-tile.js';

	/**
	 * The band: what a person can start. First the kinds (a document, a sheet, a board, …), then the
	 * workspace's templates; „Import“ beside the heading makes one from a file. One press makes
	 * the artifact (filed in `projectId` when the band sits in a project) and opens it. While one
	 * is being made the others wait; if it fails, the band says why underneath.
	 */
	let { workspaceId, projectId }: { workspaceId: Id<'workspaces'>; projectId?: Id<'projects'> } =
		$props();

	const client = useConvexClient();
	const templates = useQuery(api.artifacts.templates, () => ({ workspaceId }));
	/** The tile that is working: a kind, a template's id, or `import`. */
	let busy = $state<string | null>(null);
	let failed = $state<string | null>(null);

	async function start(
		key: string,
		make: () => Promise<Id<'artifacts'>>,
		say: (e: unknown) => string = (e) => errorText(codeOf(e))
	) {
		if (busy) return;
		busy = key;
		failed = null;
		try {
			await goto(resolve('/(member)/a/[id]', { id: await make() }));
		} catch (e) {
			failed = say(e);
		} finally {
			busy = null;
		}
	}

	// How the kinds stand. On a desk: up to four in one row, more in rows of three. On a phone:
	// rows of three, and what is left over stands two to a row, never one alone.
	const perRow = KINDS.length <= 4 ? KINDS.length : 3;
	function narrowSpan(index: number): 2 | 3 {
		const rest = KINDS.length % 3;
		const paired = rest === 2 ? 2 : rest === 1 ? 4 : 0;
		return index >= KINDS.length - paired ? 3 : 2;
	}

	const startKind = (kind: Kind) =>
		start(kind, () => startTile(client, { workspaceId, projectId, kind }));

	const startTemplate = (id: Id<'artifacts'>) =>
		start(id, () =>
			client.mutation(api.artifacts.copy, { artifactId: id, as: 'artifact', projectId })
		);

	// A file the person chooses becomes a tile of the kind that opens it.
	async function startFile() {
		if (busy) return;
		const file = await chooseFile(IMPORT_ACCEPT);
		if (!file) return;
		await start(
			'import',
			() => importTile(client, { workspaceId, projectId, file }),
			importErrorText
		);
	}
</script>

<section aria-labelledby="band-title" class="band-area flex flex-col gap-2">
	<div class="flex min-h-8 items-center justify-between gap-3">
		<h2 id="band-title" class="text-caption font-semibold text-cream-ink-2">{m.band_title()}</h2>
		<Button
			variant="quiet"
			size="xs"
			onclick={startFile}
			disabled={busy !== null && busy !== 'import'}
			loading={busy === 'import'}
		>
			<UploadSimple aria-hidden="true" />{m.action_import()}
		</Button>
	</div>
	<div class="band" style:--per-row={perRow}>
		{#each KINDS as kind, i (kind)}
			{@const Icon = KIND[kind].icon}
			<Item variant="card" size="sm" class="kind" style="--span-narrow: {narrowSpan(i)}">
				{#snippet child({ props })}
					<button
						type="button"
						{...props}
						onclick={() => startKind(kind)}
						disabled={busy !== null}
						aria-busy={busy === kind}
					>
						<ItemMedia variant="icon">
							{#if busy === kind}<Spinner aria-hidden="true" />{:else}<Icon
									aria-hidden="true"
								/>{/if}
						</ItemMedia>
						<ItemContent>
							<ItemTitle class="@max-[30rem]/band:text-body @max-[18rem]/band:text-caption"
								>{KIND[kind].name()}</ItemTitle
							>
						</ItemContent>
					</button>
				{/snippet}
			</Item>
		{/each}
		<!-- the workspace's templates follow the kinds; none yet: the kinds alone -->
		{#each templates.data ?? [] as template (template.id)}
			{@const Icon = KIND[template.kind].icon}
			<Item variant="card" size="sm" class="tile">
				<ItemMedia variant="icon">
					{#if busy === template.id}<Spinner aria-hidden="true" />{:else}<Icon
							aria-hidden="true"
						/>{/if}
				</ItemMedia>
				<ItemContent>
					<ItemTitle>
						<button
							type="button"
							class="start"
							onclick={() => startTemplate(template.id)}
							disabled={busy !== null}
							aria-busy={busy === template.id}>{template.title}</button
						>
					</ItemTitle>
					<ItemDescription>{m.band_template()}</ItemDescription>
				</ItemContent>
				<ItemActions class="actions">
					<ArtifactMenu artifact={{ ...template, template: true }} {workspaceId} />
				</ItemActions>
			</Item>
		{/each}
	</div>
	{#if failed}
		<!-- starting one failed: what happened, then what to do -->
		<p role="alert" class="text-caption text-danger-ink">{failed}</p>
	{/if}
</section>

<style>
	.band-area {
		container: band / inline-size;
	}
	.band {
		display: grid;
		/* up to four to a row on the desk; more than four stand in rows of three */
		grid-template-columns: repeat(var(--per-row), minmax(0, 1fr));
		gap: var(--card-gap, 8px);
	}
	/*
	 * Narrow (a phone): the kinds three to a row, each icon above its name, as a phone's own
	 * "new" sheets lay them out; two to a row broke „Document“ mid-word. What does not fill a
	 * row of three stands two to a row (four kinds: two rows of two), so none is left alone.
	 * A template takes the whole row.
	 */
	@container band (width < 30rem) {
		.band {
			grid-template-columns: repeat(6, minmax(0, 1fr));
		}
		.band :global(.kind) {
			grid-column: span var(--span-narrow);
			flex-direction: column;
			justify-content: center;
			gap: calc(var(--spacing) * 2);
			padding: calc(var(--spacing) * 3) calc(var(--spacing) * 2);
			text-align: center;
		}
		.band :global(.kind [data-slot='item-content']) {
			flex: none;
			width: 100%;
		}
		.band :global(.tile) {
			grid-column: 1 / -1;
		}
	}
	.band :global(button[data-slot='item']:disabled) {
		cursor: default;
	}
	/*
	 * A template's name starts it: its hit area is the whole tile, under the menu. It carries a
	 * name, a caption and a menu, so it takes the room of two kinds.
	 */
	.band :global(.tile) {
		position: relative;
		grid-column: span 2;
	}
	.band :global(.tile:has(.start:hover:not(:disabled))) {
		background: var(--item-hover);
	}
	.start {
		all: unset;
		cursor: pointer;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.start:disabled {
		cursor: default;
	}
	.start::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}
	.start:focus-visible::after {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.band :global(.tile .actions) {
		position: relative;
		z-index: 1;
	}
</style>
