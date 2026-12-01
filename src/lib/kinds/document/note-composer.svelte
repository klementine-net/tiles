<script lang="ts">
	import { onMount } from 'svelte';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Textarea } from '#lib/registry/ui/textarea/index.js';

	/**
	 * Writing a note: a new thread, a reply or an edit. The field grows with its words; Enter saves,
	 * Shift+Enter starts a new line, Esc lets go. While it saves, the key spins; when it fails, it
	 * says why here and keeps the words, so the same key tries again.
	 */
	let {
		value = '',
		label,
		placeholder,
		submitLabel,
		onsubmit,
		oncancel
	}: {
		value?: string;
		/** The field's name for screen readers. */
		label: string;
		placeholder: string;
		submitLabel: string;
		onsubmit: (text: string) => Promise<unknown>;
		oncancel: () => void;
	} = $props();

	// svelte-ignore state_referenced_locally
	let text = $state(value);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let field = $state<HTMLTextAreaElement | null>(null);
	const id = $props.id();

	onMount(() => {
		field?.focus();
		const end = field?.value.length ?? 0;
		field?.setSelectionRange(end, end);
	});

	async function submit() {
		if (busy || !text.trim()) return;
		busy = true;
		error = null;
		try {
			await onsubmit(text.trim());
		} catch (e) {
			error = errorText(codeOf(e));
		} finally {
			busy = false;
		}
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
			e.preventDefault();
			void submit();
		} else if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			oncancel();
		}
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="composer" onclick={(e) => e.stopPropagation()}>
	<Textarea
		bind:ref={field}
		bind:value={text}
		autogrow
		rows={1}
		class="max-h-60 min-h-0 py-2 text-tab"
		aria-label={label}
		aria-describedby={error ? `${id}-error` : undefined}
		{placeholder}
		{onkeydown}
	/>
	{#if error}
		<!-- error: it didn't save; the words stay, the key tries again -->
		<p id="{id}-error" class="error" role="alert">{error}</p>
	{/if}
	<div class="keys">
		<Button variant="quiet" size="xs" onclick={oncancel} disabled={busy}>{m.action_cancel()}</Button
		>
		<Button variant="primary" size="xs" loading={busy} disabled={!text.trim()} onclick={submit}
			>{submitLabel}</Button
		>
	</div>
</div>

<style>
	.composer {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 8px;
	}
	.keys {
		display: flex;
		justify-content: flex-end;
		gap: 4px;
	}
	.error {
		margin: 0;
		font-size: var(--text-caption);
		color: var(--cream-ink2);
	}
</style>
