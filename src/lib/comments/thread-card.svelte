<script lang="ts">
	import { page } from '$app/state';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import type { Thread } from './threads.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Avatar, AvatarFallback, avatarInitials } from '#lib/registry/ui/avatar/index.js';
	import { faceStyle } from '#lib/live/presence.svelte.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Dialog,
		DialogClose,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle
	} from '#lib/registry/ui/dialog/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { userOf, type Viewer } from '#lib/viewer.js';
	import { DRAFT, useRoom } from './room.svelte.js';
	import NoteComposer from './note-composer.svelte';
	import type { Anchor, Note } from './note.js';
	import NoteItem from './note-item.svelte';

	/**
	 * One thread of comments, beside a document's paper or in the panel beside a tile: its first
	 * comment, its replies under a fine line, and the reply being written. Or, with `draft`, the
	 * new thread being written on a passage. Selected, it is the card (one step up from the
	 * ground, its fine line); otherwise it lies flat. Pressing it, or moving the keyboard's focus
	 * into it, selects it (a document pins it to its passage and lights the passage).
	 */
	let {
		thread,
		draft,
		artifactId
	}: {
		thread?: Thread<Note>;
		/** The passage of a new thread (no thread yet). */
		draft?: Anchor;
		artifactId: Id<'artifacts'>;
	} = $props();

	const room = useRoom();
	const client = useConvexClient();
	const key = $derived(thread ? thread.root.id : DRAFT);
	const selected = $derived(room.selected === key);
	const resolved = $derived(thread?.root.state === 'resolved');
	const account = useQuery(api.account.me, {});
	const me = $derived(userOf((page.data as { viewer: Viewer }).viewer, account.data?.name));
	const myName = $derived(me?.name || me?.email || '');
	// The writer's face in the hue they have in this tile, as the others see them.
	const myHue = useQuery(api.presence.hue, () => ({ artifactId }));

	let confirming = $state(false);
	let deleting = $state(false);
	let deleteError = $state<string | null>(null);

	async function deleteThread() {
		if (!thread) return;
		deleting = true;
		deleteError = null;
		try {
			await client.mutation(api.notes.remove, { noteId: thread.root.id });
			confirming = false;
			room.select(null);
			toast({ verb: m.toast_deleted(), title: thread.root.text.slice(0, 60) });
		} catch {
			deleteError = m.err_unknown();
		} finally {
			deleting = false;
		}
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<article
	class="thread"
	data-thread={key}
	data-selected={selected || undefined}
	data-resolved={resolved || undefined}
	aria-label={thread ? `${thread.root.author.name}: ${thread.root.text}` : m.note_new_label()}
	onclick={() => room.select(key)}
	onfocusin={() => room.select(key)}
	onmouseenter={() => (room.hovered = key)}
	onmouseleave={() => room.hovered === key && (room.hovered = null)}
>
	{#if draft}
		<!-- the new thread: who is writing, and the composer -->
		<div class="head">
			<Avatar
				size="xs"
				style={myHue.data === undefined ? undefined : faceStyle(myHue.data)}
				aria-hidden="true"
			>
				<AvatarFallback>{avatarInitials(myName)}</AvatarFallback>
			</Avatar>
			<span class="name">{myName}</span>
		</div>
		<div class="indent">
			<NoteComposer
				label={m.note_new_label()}
				placeholder={m.note_placeholder()}
				submitLabel={m.action_add_note()}
				onsubmit={async (text) => {
					const id = await client.mutation(api.notes.add, { artifactId, anchor: draft, text });
					room.endDraft(id);
				}}
				oncancel={() => room.endDraft()}
			/>
		</div>
	{:else if thread}
		<NoteItem
			note={thread.root}
			root
			replies={thread.replies.length}
			onconfirmdelete={() => (confirming = true)}
		/>
		{#if thread.detached}
			<!-- detached: what it was on is gone; the comment says so and keeps what it quoted -->
			<p class="detached">
				{thread.root.anchor
					? thread.root.anchor.exact
						? m.note_detached_quote({ quote: thread.root.anchor.exact })
						: m.note_detached()
					: m.comment_gone()}
			</p>
		{/if}
		{#if thread.replies.length > 0 || room.replyingTo === thread.root.id}
			<div class="replies">
				{#each thread.replies as reply (reply.id)}
					<NoteItem note={reply} />
				{/each}
				{#if room.replyingTo === thread.root.id}
					<!-- a reply being written -->
					<div class="indent">
						<NoteComposer
							label={m.reply_label()}
							placeholder={m.reply_placeholder()}
							submitLabel={m.action_reply()}
							onsubmit={async (text) => {
								await client.mutation(api.notes.add, {
									artifactId,
									parentId: thread.root.id,
									text
								});
								room.replyingTo = null;
							}}
							oncancel={() => (room.replyingTo = null)}
						/>
					</div>
				{/if}
			</div>
		{/if}
	{/if}
</article>

{#if thread}
	<Dialog bind:open={confirming}>
		<DialogContent>
			<DialogHeader>
				<DialogTitle>{m.delete_thread_title()}</DialogTitle>
				<DialogDescription>
					{thread.replies.length === 1
						? m.delete_thread_body_one()
						: m.delete_thread_body_other({ count: thread.replies.length })}
				</DialogDescription>
			</DialogHeader>
			{#if deleteError}<p class="text-caption text-cream-ink-2" role="alert">{deleteError}</p>{/if}
			<DialogFooter>
				<DialogClose>
					{#snippet child({ props })}<Button {...props}>{m.action_cancel()}</Button>{/snippet}
				</DialogClose>
				<Button variant="destructive" loading={deleting} onclick={deleteThread}
					>{m.delete_thread_confirm()}</Button
				>
			</DialogFooter>
		</DialogContent>
	</Dialog>
{/if}

<style>
	.thread {
		padding: 12px 14px 8px;
		border-radius: 16px;
		cursor: pointer;
		transition:
			background-color var(--dur-quick) ease,
			box-shadow var(--dur-quick) ease;
	}
	.thread:hover {
		background: color-mix(in oklab, var(--surface) 55%, transparent);
	}
	/* Selected: the card, one step up from the ground with its fine line. Never a shadow. */
	.thread[data-selected] {
		background: var(--surface);
		box-shadow: var(--shadow-line);
		cursor: default;
	}
	.thread[data-resolved]:not([data-selected]) {
		color: var(--cream-ink3);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: var(--text-label);
	}
	.name {
		font-weight: 600;
	}
	.indent {
		padding-left: 32px;
	}
	/* Replies hang under the first note's avatar, along one fine line. */
	.replies {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin: 6px 0 0 11px;
		padding-left: 20px;
		border-left: 1px solid var(--line);
	}
	.replies .indent {
		padding-left: 0;
	}
	.detached {
		margin: 6px 0 0 30px;
		color: var(--cream-ink3);
		font-size: var(--text-caption);
	}
</style>
