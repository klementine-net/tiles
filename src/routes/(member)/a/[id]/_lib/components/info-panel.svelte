<script lang="ts">
	import { resolve } from '$app/paths';
	import { useQuery } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import LoadError from '#lib/components/load-error.svelte';
	import { ago, codeOf, dateTime, errorText } from '#lib/i18n.js';
	import { KIND } from '#lib/kinds/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import PanelFrame from './panel-frame.svelte';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';

	/**
	 * The panel beside a tile, on its Info: what it is, where it is filed, who made it and when,
	 * who changed it last and when, and (a document) its notes.
	 */
	let {
		id,
		project,
		onclose
	}: {
		id: string;
		project?: { id: Id<'projects'>; name: string };
		onclose: () => void;
	} = $props();

	const info = useQuery(api.artifacts.info, () => ({ artifactId: id }));

	const who = (by: { kind: 'agent' | 'person'; name: string } | undefined) =>
		by ? (by.kind === 'agent' ? m.panel_by_agent({ name: by.name }) : by.name) : m.panel_someone();
</script>

<PanelFrame title={m.panel_info()} closeLabel={m.panel_close()} {onclose}>
	{#if info.isLoading}
		<!-- loading: the rows' geometry -->
		<div class="flex flex-col gap-4" aria-hidden="true">
			{#each [0, 1, 2, 3] as row (row)}
				<div class="flex flex-col gap-1.5">
					<Skeleton class="h-3 w-16" />
					<Skeleton class="h-4 w-40" />
				</div>
			{/each}
		</div>
	{:else if info.error}
		<!-- error: the info could not be read; the tile itself is still there -->
		<LoadError title={m.panel_error()} description={errorText(codeOf(info.error))} />
	{:else}
		<!-- data: one row per fact, label above value -->
		{@const i = info.data}
		<dl>
			<div>
				<dt>{m.panel_kind()}</dt>
				<dd>{KIND[i.kind].name()}</dd>
			</div>
			<div>
				<dt>{m.panel_project()}</dt>
				<dd>
					{#if project}
						<a href={resolve('/(member)/p/[id]', { id: project.id })}>{project.name}</a>
					{:else}
						<span class="quiet">{m.move_none()}</span>
					{/if}
				</dd>
			</div>
			<div>
				<dt>{m.panel_created()}</dt>
				<dd>
					{who(i.createdBy)}
					<span class="quiet">{dateTime(i.createdAt)}</span>
				</dd>
			</div>
			<div>
				<dt>{m.panel_changed()}</dt>
				<dd>
					{who(i.changedBy ?? i.createdBy)}
					<span class="quiet" title={dateTime(i.changedAt)}>{ago(i.changedAt)}</span>
				</dd>
			</div>
			{#if i.kind === 'document'}
				<div>
					<dt>{m.panel_notes()}</dt>
					<dd>
						{#if i.noteCount === 0}
							<span class="quiet">{m.panel_notes_none()}</span>
						{:else}
							{m.panel_notes_count({ open: i.openNoteCount, all: i.noteCount })}
						{/if}
					</dd>
				</div>
			{/if}
		</dl>
	{/if}
</PanelFrame>

<style>
	dl {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	dt {
		font-size: var(--text-caption);
		color: var(--cream-ink3);
		margin-bottom: 3px;
	}
	dd {
		display: flex;
		flex-direction: column;
		gap: 1px;
		font-size: var(--text-label);
		color: var(--cream-ink);
	}
	dd a {
		color: inherit;
		text-decoration: none;
	}
	dd a:hover {
		text-decoration: underline;
	}
	.quiet {
		color: var(--cream-ink3);
	}
</style>
