<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import { LIMITS } from '#lib/errors.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Field,
		FieldContent,
		FieldDescription,
		FieldError,
		FieldGroup,
		FieldLabel,
		FieldTitle
	} from '#lib/registry/ui/field/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { Textarea } from '#lib/registry/ui/textarea/index.js';

	/**
	 * Settings › Agents: what the person's agents are told when an edit of theirs is refused
	 * because someone changed the same thing after they read it (`changed_since_read`). „Let it
	 * decide“ (the default): the agent reads again and decides for itself. „Tell it“: the field
	 * under it says what to do instead, and those words go with the refusal (`account.setClash`,
	 * `agent.clashNote`). The words are kept on leaving the field (Escape drops the change), and
	 * stay while it is off. `clash` comes from `account.me`: undefined while it loads, null when
	 * the person never set it.
	 */
	let { clash }: { clash: { on: boolean; text: string } | null | undefined } = $props();
	const client = useConvexClient();

	// What the field holds while it is typed in; null: the words that are kept.
	let draft = $state<string | null>(null);
	// A press the server has not answered yet, shown at once.
	let pending = $state<boolean | null>(null);
	let saving = $state(false);
	let error = $state<string | null>(null);

	const on = $derived(pending ?? clash?.on ?? false);
	const kept = $derived(clash?.text ?? '');

	async function save(next: { on: boolean; text: string }) {
		saving = true;
		error = null;
		try {
			await client.mutation(api.account.setClash, next);
			// Words typed while this was on its way stay in the field, for their own save.
			if (draft !== null && draft.trim() === next.text) draft = null;
		} catch (e) {
			const code = codeOf(e);
			error =
				code === 'clash_text_invalid'
					? m.settings_clash_invalid({ max: LIMITS.clashText })
					: errorText(code);
		} finally {
			saving = false;
			pending = null;
		}
	}

	function choose(next: boolean) {
		if (next === on) return;
		pending = next;
		// Turned on with nothing written yet: a sentence to start from, for the person to change.
		const text = (draft ?? kept).trim() || (next ? m.settings_clash_suggestion() : '');
		void save({ on: next, text });
	}

	// The client sends one person's changes in order, so a save never waits for the one before.
	function keepText() {
		if (draft === null) return;
		if (draft.trim() === kept) {
			draft = null;
			error = null;
			return;
		}
		void save({ on: true, text: draft.trim() });
	}
</script>

<!-- A group, so the row lays itself out by its width: on a phone the words stand above the keys. -->
<FieldGroup class="gap-4">
	<Field orientation="responsive" aria-labelledby="clash-title">
		<FieldContent>
			<FieldTitle id="clash-title">{m.settings_clash()}</FieldTitle>
			<FieldDescription>{m.settings_clash_body()}</FieldDescription>
		</FieldContent>
		{#if clash === undefined}
			<!-- loading: the two keys' geometry -->
			<Skeleton class="h-8 w-44" aria-hidden="true" />
		{:else}
			<!-- data: the person's choice; a press shows at once and goes back if it was not kept -->
			<div class="flex gap-1" aria-busy={saving || undefined}>
				<Button
					size="sm"
					variant={on ? 'quiet' : 'secondary'}
					aria-pressed={!on}
					onclick={() => choose(false)}>{m.settings_clash_decide()}</Button
				>
				<Button
					size="sm"
					variant={on ? 'secondary' : 'quiet'}
					aria-pressed={on}
					onclick={() => choose(true)}>{m.settings_clash_tell()}</Button
				>
			</div>
		{/if}
	</Field>
	{#if clash !== undefined && on}
		<!-- told: the words the agent is given, kept when the field is left -->
		<Field>
			<FieldLabel for="clash-text">{m.settings_clash_text()}</FieldLabel>
			<Textarea
				id="clash-text"
				rows={2}
				value={draft ?? (pending ? kept || m.settings_clash_suggestion() : kept)}
				maxlength={LIMITS.clashText}
				aria-invalid={error ? true : undefined}
				aria-describedby="clash-text-msg"
				oninput={(event: Event) => (draft = (event.currentTarget as HTMLTextAreaElement).value)}
				onblur={keepText}
				onkeydown={(event: KeyboardEvent) => {
					if (event.key === 'Escape' && draft !== null) {
						// The change is dropped; the dialog stays open.
						event.preventDefault();
						event.stopPropagation();
						draft = null;
						error = null;
					}
				}}
			/>
			{#if error}
				<!-- error: the words were not kept; the field keeps what was typed, to be put right -->
				<FieldError id="clash-text-msg">{error}</FieldError>
			{:else}
				<FieldDescription id="clash-text-msg">{m.settings_clash_hint()}</FieldDescription>
			{/if}
		</Field>
	{:else if error}
		<!-- error: the press was not kept; pressing again tries again -->
		<p role="alert" class="text-caption text-danger-ink">{error}</p>
	{/if}
</FieldGroup>
