<script lang="ts">
	import CopyBlock from '#lib/components/copy-block.svelte';
	import { m } from '#lib/paraglide/messages.js';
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
	import { Field, FieldDescription, FieldError, FieldLabel } from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { Textarea } from '#lib/registry/ui/textarea/index.js';
	import { reportPage, WHAT_MAX } from '#lib/report.js';
	import { problem } from '../report.svelte.js';

	/**
	 * „Report a problem“, as a dialog over whatever is open: what happened, in the person's
	 * words; an address to answer, if they want an answer; the report the app made, shown whole
	 * before anything leaves; what the makers do with it; and „Send report“. Its state and its sending are `problem`'s
	 * (`report.svelte.ts`), which also opens it (`problem.ask()`); this draws them. Mount it
	 * once, around every page.
	 *
	 * Escape, the veil and Cancel close it and keep what was written for the next opening; while
	 * a report is on its way it stays. A report that could not be sent names the page outside
	 * the app, as an address to copy: the desktop window opens no address but the app's own.
	 */
	const id = $props.id();

	const status = $derived(problem.status);
	const sending = $derived(status.is === 'sending');
	let whatField = $state<HTMLTextAreaElement | null>(null);
	let emailField = $state<HTMLInputElement | null>(null);

	async function send(event: SubmitEvent) {
		event.preventDefault();
		await problem.send();
		// A field to put right takes the caret, so the next key typed fixes it.
		const after = problem.status;
		if (after.is === 'fix') (after.field === 'what' ? whatField : emailField)?.focus();
	}
</script>

<Dialog bind:open={() => problem.open, (open) => (open ? problem.ask() : problem.close())}>
	<DialogContent class="sm:max-w-[36rem]" data-testid="report">
		{#if status.is === 'sent'}
			<!-- sent: the thanks in the form's place, and the way out -->
			<DialogHeader>
				<DialogTitle>{m.report_problem()}</DialogTitle>
				<DialogDescription role="status"
					>{m.report_sent()}{status.answered ? ` ${m.report_sent_answer()}` : ''}</DialogDescription
				>
			</DialogHeader>
			<DialogFooter>
				<DialogClose>
					{#snippet child({ props })}
						<Button {...props} variant="primary">{m.action_close()}</Button>
					{/snippet}
				</DialogClose>
			</DialogFooter>
		{:else}
			<!-- idle, sending, a field to fix, or not sent: the form, with the line that says which -->
			<form class="flex flex-col gap-5" novalidate onsubmit={send}>
				<DialogHeader>
					<DialogTitle>{m.report_problem()}</DialogTitle>
					<DialogDescription>{m.report_note()}</DialogDescription>
				</DialogHeader>
				<Field>
					<FieldLabel for="{id}-what">{m.report_what()}</FieldLabel>
					<Textarea
						id="{id}-what"
						bind:ref={whatField}
						bind:value={problem.what}
						rows={4}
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
				<Field>
					<FieldLabel for="{id}-email">{m.report_email()}</FieldLabel>
					<Input
						id="{id}-email"
						type="email"
						bind:ref={emailField}
						bind:value={problem.email}
						autocomplete="email"
						maxlength={254}
						aria-invalid={status.is === 'fix' && status.field === 'email' ? true : undefined}
						aria-describedby="{id}-email-msg"
					/>
					{#if status.is === 'fix' && status.field === 'email'}
						<FieldError id="{id}-email-msg">{status.words}</FieldError>
					{:else}
						<FieldDescription id="{id}-email-msg">{m.report_email_hint()}</FieldDescription>
					{/if}
				</Field>
				<div class="flex flex-col gap-1.5">
					<p id="{id}-read" class="text-label text-cream-ink-2">{m.report_read()}</p>
					{#if problem.text === null}
						<!-- loading: the report is being put together; its room -->
						<Skeleton class="h-28 w-full" />
					{:else}
						<!-- every line of it is there; a long one scrolls in its own room, so Send stays near -->
						<CopyBlock
							describedby="{id}-read"
							text={problem.text}
							class="[&>code]:max-h-48 [&>code]:overflow-y-auto"
						/>
					{/if}
				</div>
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
				<!-- what is done with it: said beside the key that sends it, as the site's form says it -->
				<p class="text-caption text-cream-ink-2">{m.report_kept()}</p>
				<DialogFooter>
					<DialogClose>
						{#snippet child({ props })}
							<Button {...props} type="button" disabled={sending}>{m.action_cancel()}</Button>
						{/snippet}
					</DialogClose>
					<!-- the report goes as it is shown: not before it is there -->
					<Button
						type="submit"
						variant="primary"
						loading={sending}
						disabled={problem.making || problem.text === null}>{m.report_send()}</Button
					>
				</DialogFooter>
			</form>
		{/if}
	</DialogContent>
</Dialog>
