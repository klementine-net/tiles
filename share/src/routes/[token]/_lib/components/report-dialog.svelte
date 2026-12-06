<script lang="ts">
	import { REASONS, REPORT_LIMITS, type Reason } from '../../../../reasons.js';
	import { errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Dialog,
		DialogClose,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
		DialogTrigger
	} from '#lib/registry/ui/dialog/index.js';
	import { Field, FieldError, FieldLabel } from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { NativeSelect, NativeSelectOption } from '#lib/registry/ui/select/index.js';
	import { Textarea } from '#lib/registry/ui/textarea/index.js';

	/** „Report“: whoever sees a tile that should not be here says so. A person reads it. */
	let { token }: { token: string } = $props();

	const id = $props.id();
	const WORDS: Record<Reason, () => string> = {
		harmful: m.shared_reason_harmful,
		illegal: m.shared_reason_illegal,
		private: m.shared_reason_private,
		rights: m.shared_reason_rights,
		other: m.shared_reason_other
	};

	let open = $state(false);
	let reason = $state<Reason>('harmful');
	let note = $state('');
	let contact = $state('');
	let step = $state<'writing' | 'sending' | 'sent'>('writing');
	let error = $state<string | null>(null);

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (step !== 'writing') return;
		step = 'sending';
		error = null;
		try {
			const response = await fetch(`/${token}/report`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ reason, note, contact })
			});
			if (!response.ok) {
				const said = (await response.json().catch(() => null)) as { code?: string } | null;
				throw said?.code ?? 'internal';
			}
			step = 'sent';
		} catch (e) {
			error = errorText(typeof e === 'string' ? e : 'network');
			step = 'writing';
		}
	}
</script>

<Dialog bind:open>
	<DialogTrigger>
		{#snippet child({ props })}
			<button {...props} type="button" class="foot-link cursor-pointer">{m.shared_report()}</button>
		{/snippet}
	</DialogTrigger>
	<DialogContent>
		{#if step === 'sent'}
			<!-- sent: thanks, and what happens now -->
			<DialogHeader>
				<DialogTitle>{m.shared_report_sent_title()}</DialogTitle>
				<DialogDescription>{m.shared_report_sent_body()}</DialogDescription>
			</DialogHeader>
			<DialogFooter>
				<DialogClose>
					{#snippet child({ props })}<Button {...props} variant="primary">
							{m.action_close()}
						</Button>{/snippet}
				</DialogClose>
			</DialogFooter>
		{:else}
			<form class="flex flex-col gap-5" onsubmit={send}>
				<DialogHeader>
					<DialogTitle>{m.shared_report_title()}</DialogTitle>
					<DialogDescription>{m.shared_report_body()}</DialogDescription>
				</DialogHeader>
				<Field>
					<FieldLabel for="{id}-reason">{m.shared_report_reason()}</FieldLabel>
					<NativeSelect id="{id}-reason" bind:value={reason}>
						{#each REASONS as r (r)}<NativeSelectOption value={r}>
								{WORDS[r]()}
							</NativeSelectOption>{/each}
					</NativeSelect>
				</Field>
				<Field>
					<FieldLabel for="{id}-note">{m.shared_report_note()}</FieldLabel>
					<Textarea id="{id}-note" bind:value={note} maxlength={REPORT_LIMITS.note} rows={3} />
				</Field>
				<Field>
					<FieldLabel for="{id}-contact">{m.shared_report_contact()}</FieldLabel>
					<Input
						id="{id}-contact"
						type="email"
						autocomplete="email"
						bind:value={contact}
						maxlength={REPORT_LIMITS.contact}
					/>
				</Field>
				{#if error}<FieldError>{error}</FieldError>{/if}
				<DialogFooter>
					<DialogClose>
						{#snippet child({ props })}
							<Button {...props} type="button" disabled={step === 'sending'}>
								{m.action_cancel()}
							</Button>
						{/snippet}
					</DialogClose>
					<Button type="submit" variant="primary" loading={step === 'sending'}>
						{m.shared_report_send()}
					</Button>
				</DialogFooter>
			</form>
		{/if}
	</DialogContent>
</Dialog>
