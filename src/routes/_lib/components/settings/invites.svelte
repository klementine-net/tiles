<script lang="ts">
	import { onMount } from 'svelte';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { ago, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Field, FieldLabel } from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import {
		Item,
		ItemActions,
		ItemContent,
		ItemDescription,
		ItemFooter,
		ItemGroup,
		ItemTitle
	} from '#lib/registry/ui/item/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';

	/**
	 * Inviting someone into this workspace by email, and the invitations that are still open.
	 * The identity provider sends the email and keeps the list (src/routes/api/invites); a
	 * person who accepts shows up among the members once they have opened the app.
	 */
	let { workspaceId }: { workspaceId: Id<'workspaces'> } = $props();

	type Invite = { code: string; email: string; createdAt: string | null };

	/** The open invitations. Exactly one of: loading, error (with its code), data. */
	let open = $state<
		| { status: 'loading' }
		| { status: 'error'; code?: string }
		| { status: 'data'; invites: Invite[] }
	>({ status: 'loading' });
	let email = $state('');
	let sending = $state(false);
	let sendError = $state<string | null>(null);
	/** The rows being withdrawn, and the ones whose withdrawal failed (by invitation code). */
	let busy = $state<string[]>([]);
	let failed = $state<Record<string, string>>({});

	/** Calls the invitations route; a refusal throws its error code. */
	async function call<T>(method: 'GET' | 'POST' | 'DELETE', body?: unknown): Promise<T> {
		const response = await fetch(
			method === 'GET'
				? `/api/invites?workspaceId=${encodeURIComponent(workspaceId)}`
				: '/api/invites',
			method === 'GET'
				? undefined
				: {
						method,
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify(body)
					}
		);
		const data = (await response.json().catch(() => ({}))) as T & { code?: string };
		if (!response.ok) throw new Error(data.code ?? 'unknown');
		return data;
	}
	const codeOf = (e: unknown) =>
		e instanceof Error && e.message !== 'unknown' ? e.message : undefined;

	async function load() {
		try {
			const { invites } = await call<{ invites: Invite[] }>('GET');
			open = { status: 'data', invites };
		} catch (e) {
			open = { status: 'error', code: codeOf(e) };
		}
	}
	onMount(load);

	async function send(event: SubmitEvent) {
		event.preventDefault();
		const to = email.trim();
		if (sending || !to) return;
		sending = true;
		sendError = null;
		try {
			await call('POST', { workspaceId, email: to });
			email = '';
			toast({ verb: m.invite_sent(), title: to });
			await load();
		} catch (e) {
			sendError = errorText(codeOf(e));
		} finally {
			sending = false;
		}
	}

	async function revoke(invite: Invite) {
		if (busy.includes(invite.code)) return;
		busy = [...busy, invite.code];
		failed = Object.fromEntries(Object.entries(failed).filter(([code]) => code !== invite.code));
		try {
			await call('DELETE', { workspaceId, code: invite.code });
			toast({ verb: m.invite_revoked(), title: invite.email });
			await load();
		} catch (e) {
			failed = { ...failed, [invite.code]: errorText(codeOf(e)) };
		} finally {
			busy = busy.filter((code) => code !== invite.code);
		}
	}
</script>

<div class="flex flex-col gap-5">
	<form class="flex flex-col gap-2" onsubmit={send}>
		<div class="flex items-end gap-3">
			<Field class="flex-1">
				<FieldLabel for="invite-email">{m.invite_label()}</FieldLabel>
				<Input
					id="invite-email"
					type="email"
					bind:value={email}
					placeholder={m.invite_placeholder()}
					autocomplete="off"
					maxlength={254}
					aria-invalid={sendError ? true : undefined}
					aria-describedby={sendError ? 'invite-error' : undefined}
				/>
			</Field>
			<Button type="submit" variant="primary" loading={sending} disabled={!email.trim()}
				>{m.invite_send()}</Button
			>
		</div>
		<!-- the refusal sits under the row, so the key stays level with the field -->
		{#if sendError}
			<p id="invite-error" role="alert" class="text-caption text-danger-ink">{sendError}</p>
		{/if}
	</form>

	{#if open.status === 'loading'}
		<!-- loading: one row's geometry -->
		<Skeleton class="h-14 w-full" aria-hidden="true" />
	{:else if open.status === 'error'}
		<!-- error: the open invitations could not be read; inviting above still works -->
		<p role="alert" class="text-caption text-cream-ink-2">
			{open.code ? errorText(open.code) : m.invites_error()}
		</p>
	{:else if open.invites.length > 0}
		<!-- data: who is invited and has not arrived (none open: nothing to show) -->
		<section class="flex flex-col gap-2" aria-labelledby="invites-title">
			<h3 id="invites-title" class="text-caption font-semibold text-cream-ink-2">
				{m.invites_title()}
			</h3>
			<ItemGroup class="-mx-3" aria-labelledby="invites-title">
				{#each open.invites as invite (invite.code)}
					<Item size="sm">
						<ItemContent>
							<ItemTitle>{invite.email}</ItemTitle>
							{#if invite.createdAt && !Number.isNaN(Date.parse(invite.createdAt))}
								<ItemDescription
									>{m.invite_when({ when: ago(Date.parse(invite.createdAt)) })}</ItemDescription
								>
							{/if}
						</ItemContent>
						<ItemActions>
							<Button
								size="xs"
								variant="secondary"
								loading={busy.includes(invite.code)}
								onclick={() => revoke(invite)}>{m.invite_revoke()}</Button
							>
						</ItemActions>
						{#if failed[invite.code]}
							<!-- this row's withdrawal failed: what happened; the key above runs it again -->
							<ItemFooter role="alert">
								<span class="text-caption text-danger-ink">{failed[invite.code]}</span>
							</ItemFooter>
						{/if}
					</Item>
				{/each}
			</ItemGroup>
		</section>
	{/if}
</div>
