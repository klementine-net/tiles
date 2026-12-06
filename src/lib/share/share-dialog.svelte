<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { Copier } from '#lib/clipboard.svelte.js';
	import { codeOf, dateTime, errorText } from '#lib/i18n.js';
	import type { Kind } from '#lib/kinds/records.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Dialog,
		DialogCloseButton,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle
	} from '#lib/registry/ui/dialog/index.js';
	import { FieldError } from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { SHARE_DAYS } from './service.js';

	/**
	 * Sharing a tile by link. Exactly one of three:
	 * - no link: what a link does and what stays here, and the key that makes it;
	 * - a link: the link to copy, of when the copy is and when it goes, and the two things one does
	 *   with it later (put the tile as it is now behind it, stop sharing);
	 * - stopping: asked once, because a link that ended never works again.
	 * Nothing leaves before „Make a link“ is pressed, and a change of the tile leaves only with
	 * „Update the copy“. Words stand above the keys, never beside them.
	 */
	let {
		open = $bindable(false),
		tile,
		to,
		link,
		returnFocus
	}: {
		open?: boolean;
		tile: { id: Id<'artifacts'>; kind: Kind; title: string };
		/** The host a copy goes to; null: none goes anywhere from here any more. */
		to: string | null;
		link: { url: string; madeAt: number; expiresAt: number; changed: boolean } | null;
		/** What gets the focus back when the dialog closes. */
		returnFocus: () => HTMLElement | null;
	} = $props();

	const client = useConvexClient();
	const copier = new Copier();
	const uid = $props.id();
	let stopping = $state(false);
	let busy = $state<'make' | 'stop' | null>(null);
	let error = $state<string | null>(null);
	/** Said once something is done, for whoever does not see it change. */
	let done = $state('');
	let copyKey = $state<HTMLButtonElement | null>(null);
	/** A copy was just sent: the key that copies its link takes the focus once it is there. */
	let sent = $state(false);
	$effect(() => {
		if (!sent || !copyKey) return;
		copyKey.focus();
		sent = false;
	});

	$effect(() => {
		if (!open) return;
		stopping = false;
		error = null;
		done = '';
		sent = false;
	});

	/**
	 * What of this kind of tile does not go along (a page: what does). Comments never do,
	 * whatever the kind: a kind with nothing else to say says that.
	 */
	const stays = $derived(
		(
			{
				document: m.share_stays_document,
				slides: m.share_stays_slides,
				dashboard: m.share_stays_dashboard
			} as Partial<Record<Kind, () => string>>
		)[tile.kind]?.() ?? m.share_stays_comments()
	);
	const goes = $derived(tile.kind === 'page' ? m.share_goes_page() : undefined);
	const day = (at: number) =>
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'long' }).format(at);

	async function run(what: 'make' | 'stop', work: () => Promise<void>) {
		if (busy) return;
		busy = what;
		error = null;
		try {
			await work();
		} catch (e) {
			error = errorText(codeOf(e));
		} finally {
			busy = null;
		}
	}

	const make = () =>
		run('make', async () => {
			const first = link === null;
			await client.action(api.sharing.make, { artifactId: tile.id });
			done = first ? m.share_ready() : m.share_updated();
			sent = true;
		});

	const stop = () =>
		run('stop', async () => {
			await client.action(api.sharing.stop, { artifactId: tile.id });
			open = false;
			toast({ verb: m.toast_share_stopped(), title: tile.title });
		});
</script>

<Dialog bind:open>
	<DialogContent
		onCloseAutoFocus={(event) => {
			const target = returnFocus();
			if (!target) return;
			event.preventDefault();
			target.focus();
		}}
	>
		{#if stopping}
			<!-- stopping: the link ends for good -->
			<DialogHeader>
				<DialogTitle>{m.share_stop_title({ title: tile.title })}</DialogTitle>
				<DialogDescription>{m.share_stop_body()}</DialogDescription>
			</DialogHeader>
			{#if error}<FieldError>{error}</FieldError>{/if}
			<DialogFooter>
				<Button disabled={busy !== null} onclick={() => (stopping = false)}
					>{m.action_cancel()}</Button
				>
				<Button variant="destructive" loading={busy === 'stop'} onclick={stop}
					>{m.share_stop()}</Button
				>
			</DialogFooter>
		{:else if link}
			<!-- a link: to copy, to bring up to date, to end -->
			<DialogCloseButton aria-label={m.action_close()} />
			<DialogHeader>
				<DialogTitle>{m.share_title({ title: tile.title })}</DialogTitle>
				<DialogDescription>
					{m.share_state({ when: dateTime(link.madeAt), day: day(link.expiresAt) })}
					{#if link.changed}<strong class="font-semibold text-cream-ink">{m.share_changed()}</strong
						>{/if}
				</DialogDescription>
			</DialogHeader>
			<div class="flex flex-col gap-3">
				<label class="sr-only" for="{uid}-link">{m.share_link()}</label>
				<Input
					id="{uid}-link"
					readonly
					value={link.url}
					onfocus={(event) => event.currentTarget.select()}
				/>
				<Button bind:ref={copyKey} variant="primary" onclick={() => copier.copy(link.url)}>
					{copier.copied ? m.action_copied() : m.action_copy_link()}
				</Button>
				{#if copier.failed}<FieldError>{m.share_copy_failed()}</FieldError>{/if}
			</div>
			{#if error}<FieldError>{error}</FieldError>{/if}
			<DialogFooter>
				<Button variant="quiet" disabled={busy !== null} onclick={() => (stopping = true)}
					>{m.share_stop()}</Button
				>
				{#if to !== null}
					<Button loading={busy === 'make'} onclick={make}>{m.share_update()}</Button>
				{/if}
			</DialogFooter>
		{:else}
			<!-- no link yet: what it does, and what stays -->
			<DialogHeader>
				<DialogTitle>{m.share_title({ title: tile.title })}</DialogTitle>
				<DialogDescription>{m.share_body()}</DialogDescription>
			</DialogHeader>
			<div class="flex flex-col gap-2 text-body text-cream-ink-2">
				{#if goes}<p>{goes}</p>{/if}
				<p>{stays}</p>
				<p>{m.share_days({ host: to ?? '', days: SHARE_DAYS })}</p>
			</div>
			{#if error}<FieldError>{error}</FieldError>{/if}
			<DialogFooter>
				<Button disabled={busy !== null} onclick={() => (open = false)}>{m.action_cancel()}</Button>
				<Button variant="primary" loading={busy === 'make'} onclick={make}>{m.share_make()}</Button>
			</DialogFooter>
		{/if}
		<p class="sr-only" role="status">{done}</p>
	</DialogContent>
</Dialog>
