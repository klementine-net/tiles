<script lang="ts">
	import CopyBlock from '#lib/components/copy-block.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Field, FieldDescription, FieldError, FieldLabel } from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { Textarea } from '#lib/registry/ui/textarea/index.js';
	import { reportPage, WHAT_MAX } from '#lib/report.js';
	import { cn } from '#lib/utils.js';
	import type { ProblemReport } from '../report.svelte.js';

	/**
	 * A report of a problem as a form: what happened, in the person's words; the report, shown
	 * whole before anything leaves; an address to answer, if they want an answer; and Send. The
	 * report's state and its sending are `ProblemReport`'s (`report.svelte.ts`); this draws them.
	 * A report that could not be sent names the page outside the app, as an address to copy: the
	 * desktop window opens no address but the app's own.
	 */
	let { report, class: className }: { report: ProblemReport; class?: string } = $props();
	const id = $props.id();

	const status = $derived(report.status);
	let whatField = $state<HTMLTextAreaElement | null>(null);
	let emailField = $state<HTMLInputElement | null>(null);

	async function send(event: SubmitEvent) {
		event.preventDefault();
		await report.send();
		// A field to put right takes the caret, so the next key typed fixes it.
		const after = report.status;
		if (after.is === 'fix') (after.field === 'what' ? whatField : emailField)?.focus();
	}
</script>

{#if report.text === null}
	<!-- not made yet: nothing to show -->
{:else if status.is === 'sent'}
	<!-- sent: one line in the form's place -->
	<p role="status" class={cn('w-full text-left text-body', className)} data-testid="report">
		{m.report_sent()}{status.answered ? ` ${m.report_sent_answer()}` : ''}
	</p>
{:else}
	<!-- idle, sending, a field to fix, or not sent: the form, with the line that says which -->
	<form
		class={cn('flex w-full flex-col gap-4 text-left', className)}
		data-testid="report"
		novalidate
		onsubmit={send}
	>
		<Field>
			<FieldLabel for="{id}-what">{m.report_what()}</FieldLabel>
			<Textarea
				id="{id}-what"
				bind:ref={whatField}
				bind:value={report.what}
				rows={3}
				maxlength={WHAT_MAX}
				aria-invalid={status.is === 'fix' && status.field === 'what' ? true : undefined}
				aria-describedby="{id}-what-msg"
			/>
			{#if status.is === 'fix' && status.field === 'what'}
				<FieldError id="{id}-what-msg">{status.words}</FieldError>
			{:else}
				<FieldDescription id="{id}-what-msg">{m.report_what_hint()}</FieldDescription>
			{/if}
		</Field>
		<div class="flex flex-col gap-1.5">
			<p id="{id}-read" class="text-label text-cream-ink-2">{m.report_read()}</p>
			<!-- every line of it is there; a long one scrolls in its own room, so Send stays near -->
			<CopyBlock
				describedby="{id}-read"
				text={report.text}
				class="[&>code]:max-h-80 [&>code]:overflow-y-auto"
			/>
		</div>
		<Field>
			<FieldLabel for="{id}-email">{m.report_email()}</FieldLabel>
			<Input
				id="{id}-email"
				type="email"
				bind:ref={emailField}
				bind:value={report.email}
				autocomplete="email"
				maxlength={254}
				aria-invalid={status.is === 'fix' && status.field === 'email' ? true : undefined}
				aria-describedby={status.is === 'fix' && status.field === 'email'
					? `${id}-email-msg`
					: undefined}
			/>
			{#if status.is === 'fix' && status.field === 'email'}
				<FieldError id="{id}-email-msg">{status.words}</FieldError>
			{/if}
		</Field>
		{#if status.is === 'failed'}
			<!-- not sent: what happened, and where it can be sent instead (not after „too many“) -->
			<div class="flex flex-col gap-1.5">
				<p role="alert" class="text-caption text-danger-ink">{status.words}</p>
				{#if status.elsewhere}
					<p id="{id}-where" class="text-label text-cream-ink-2">{m.report_where()}</p>
					<CopyBlock describedby="{id}-where" text={reportPage(__APP_VERSION__)} />
				{/if}
			</div>
		{/if}
		<div class="flex flex-col items-start gap-2">
			<Button type="submit" size="sm" variant="primary" loading={status.is === 'sending'}
				>{m.report_send()}</Button
			>
			<p class="text-caption text-cream-ink-2">{m.report_note()}</p>
		</div>
	</form>
{/if}
