<script lang="ts">
	import { faceStyle } from '#lib/live/presence.svelte.js';
	import { useConvexClient } from 'convex-svelte';
	import ArrowBendUpLeft from 'phosphor-svelte/lib/ArrowBendUpLeft';
	import ArrowCounterClockwise from 'phosphor-svelte/lib/ArrowCounterClockwise';
	import Check from 'phosphor-svelte/lib/Check';
	import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
	import Robot from 'phosphor-svelte/lib/Robot';
	import Trash from 'phosphor-svelte/lib/Trash';
	import { api } from '#convex/_generated/api.js';
	import { ago, codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import {
		Avatar,
		AvatarFallback,
		AvatarImage,
		avatarInitials
	} from '#lib/registry/ui/avatar/index.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import type { Note } from './note.js';
	import { useRoom } from './room.svelte.js';
	import NoteAction from './note-action.svelte';
	import NoteComposer from './note-composer.svelte';

	/**
	 * One comment: who wrote it and when, the words, and its actions. A thread's first comment
	 * carries its number in the tile, Reply and Resolve (or Reopen); your own add Edit and Delete.
	 * An agent's stands under the agent's name, with its glyph for a face. Editing swaps the words
	 * for the composer. An action that fails says so here, with Try again; nothing else on the
	 * page changes. Deleting a thread that has replies asks first (`onconfirmdelete`).
	 */
	let {
		note,
		root = false,
		replies = 0,
		onconfirmdelete
	}: {
		note: Omit<Note, 'anchor'>;
		/** The thread's first note (the one with the passage). */
		root?: boolean;
		/** The thread's reply count, for deciding whether deleting needs a question. */
		replies?: number;
		onconfirmdelete?: () => void;
	} = $props();

	const room = useRoom();
	const client = useConvexClient();
	let busy = $state(false);
	let failed = $state<{ message: string; retry: () => void } | null>(null);

	const editing = $derived(room.editing === note.id);
	const resolved = $derived(note.state === 'resolved');
	const edited = $derived(note.updatedAt - note.createdAt > 1000 && !(root && resolved));

	async function act(run: () => Promise<unknown>) {
		busy = true;
		failed = null;
		try {
			await run();
		} catch (e) {
			failed = { message: errorText(codeOf(e)), retry: () => void act(run) };
		} finally {
			busy = false;
		}
	}

	const resolve = () =>
		act(() =>
			client.mutation(api.notes.setState, {
				noteId: note.id,
				state: resolved ? 'open' : 'resolved'
			})
		);

	function remove() {
		if (root && replies > 0) return onconfirmdelete?.();
		void act(async () => {
			await client.mutation(api.notes.remove, { noteId: note.id });
			if (root) room.select(null);
			toast({ verb: m.toast_deleted(), title: note.text.slice(0, 60) });
		});
	}
</script>

<div class="note" data-root={root || undefined}>
	<div class="head">
		{#if note.author.agent}
			<!-- an agent: no face of a person, and no person's hue -->
			<Avatar size="xs" variant="cream" aria-hidden="true">
				<AvatarFallback><Robot /></AvatarFallback>
			</Avatar>
		{:else}
			<Avatar size="xs" style={faceStyle(note.author.hue)} aria-hidden="true">
				{#if note.author.picture}<AvatarImage src={note.author.picture} alt="" />{/if}
				<AvatarFallback>{avatarInitials(note.author.name)}</AvatarFallback>
			</Avatar>
		{/if}
		<span
			class="name"
			title={note.author.agent ? m.comment_by_agent({ name: note.author.name }) : undefined}
			>{note.author.name}</span
		>
		<time class="when" datetime={new Date(note.createdAt).toISOString()}>{ago(note.createdAt)}</time
		>
		{#if edited}<span class="when">· {m.note_edited()}</span>{/if}
		{#if root}
			<span class="state">
				{#if resolved}{m.note_resolved()}{:else if note.status === 'answered'}{m.comment_answered()}{/if}
				{#if note.n !== undefined}
					<span class="number" aria-label={m.comment_n({ n: note.n })}>{note.n}</span>
				{/if}
			</span>
		{/if}
	</div>

	<div class="body">
		{#if editing}
			<!-- editing: the composer over your own words -->
			<NoteComposer
				value={note.text}
				label={m.note_edit_label()}
				placeholder={m.note_placeholder()}
				submitLabel={m.action_save()}
				onsubmit={async (text) => {
					await client.mutation(api.notes.update, { noteId: note.id, text });
					room.editing = null;
				}}
				oncancel={() => (room.editing = null)}
			/>
		{:else}
			<p class="text">{note.text}</p>
			<div class="actions">
				{#if root}
					<NoteAction
						label={m.action_reply()}
						disabled={busy}
						onclick={() => {
							room.select(note.id);
							room.editing = null;
							room.replyingTo = note.id;
						}}><ArrowBendUpLeft aria-hidden="true" /></NoteAction
					>
					<NoteAction
						label={resolved ? m.action_reopen() : m.action_resolve()}
						disabled={busy}
						onclick={resolve}
						>{#if resolved}<ArrowCounterClockwise aria-hidden="true" />{:else}<Check
								aria-hidden="true"
							/>{/if}</NoteAction
					>
				{/if}
				{#if note.mine}
					<NoteAction
						label={m.action_edit()}
						disabled={busy}
						onclick={() => {
							room.select(note.parentId ?? note.id);
							room.replyingTo = null;
							room.editing = note.id;
						}}><PencilSimple aria-hidden="true" /></NoteAction
					>
					<NoteAction label={m.action_delete()} disabled={busy} onclick={remove}
						><Trash aria-hidden="true" /></NoteAction
					>
				{/if}
			</div>
		{/if}
		{#if failed}
			<!-- error: this note's own action failed; the rest of the page is untouched -->
			<p class="error" role="alert">
				{failed.message}
				<Button variant="quiet" size="xs" onclick={failed.retry}>{m.action_retry()}</Button>
			</p>
		{/if}
	</div>
</div>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		font-size: var(--text-label);
		line-height: var(--text-label--line-height);
	}
	.name {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.when {
		color: var(--cream-ink3);
		font-size: var(--text-caption);
		white-space: nowrap;
	}
	.state {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-left: auto;
		color: var(--cream-ink3);
		font-size: var(--text-caption);
		white-space: nowrap;
	}
	/* The thread's number in the tile, so it can be named to an agent („do comment 3“). */
	.number {
		display: grid;
		place-items: center;
		min-width: 20px;
		height: 20px;
		padding: 0 5px;
		border-radius: 9999px;
		background: var(--cream-strong);
		color: var(--cream-ink);
		font-size: 11.5px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	/* The words and the actions line up past the avatar (24px + the 8px gap). */
	.body {
		padding-left: 32px;
	}
	.text {
		margin: 2px 0 0;
		font-size: var(--text-tab);
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.actions {
		display: flex;
		gap: 2px;
		margin: 4px 0 0 -6px;
	}
	.error {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 6px 0 0;
		color: var(--cream-ink2);
		font-size: var(--text-caption);
	}
</style>
