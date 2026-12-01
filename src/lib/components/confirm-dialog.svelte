<script lang="ts">
	import { codeOf, errorText } from '#lib/i18n.js';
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

	/**
	 * Asks before something that cannot be undone (deleting for good, emptying the trash): what
	 * will happen, Cancel, and the destructive key. It stays open while the action runs and when
	 * it fails, with the reason above the keys; it closes once the action is done.
	 *
	 * @example
	 * <ConfirmDialog bind:open title="Delete „Budget“ for good?" body="…" action="Delete for good" onconfirm={remove} />
	 */
	let {
		open = $bindable(false),
		title,
		body,
		action,
		onconfirm,
		returnFocus
	}: {
		open?: boolean;
		title: string;
		body: string;
		/** The destructive key's words; they say what happens („Delete for good“). */
		action: string;
		onconfirm: () => Promise<void>;
		/** Where focus goes on close when the control that opened it may be gone. */
		returnFocus?: () => HTMLElement | null | undefined;
	} = $props();

	let busy = $state(false);
	let error = $state<string | null>(null);
	$effect(() => {
		if (open) error = null;
	});

	async function confirm() {
		if (busy) return;
		busy = true;
		error = null;
		try {
			await onconfirm();
			open = false;
		} catch (e) {
			error = errorText(codeOf(e));
		} finally {
			busy = false;
		}
	}
</script>

<Dialog bind:open>
	<DialogContent
		onCloseAutoFocus={(event) => {
			const to = returnFocus?.();
			if (!to?.isConnected) return;
			event.preventDefault();
			to.focus();
		}}
	>
		<DialogHeader>
			<DialogTitle>{title}</DialogTitle>
			<DialogDescription>{body}</DialogDescription>
		</DialogHeader>
		{#if error}<p role="alert" class="text-caption text-danger-ink">{error}</p>{/if}
		<DialogFooter>
			<DialogClose>
				{#snippet child({ props })}
					<Button {...props} disabled={busy}>{m.action_cancel()}</Button>
				{/snippet}
			</DialogClose>
			<Button variant="destructive" loading={busy} onclick={confirm}>{action}</Button>
		</DialogFooter>
	</DialogContent>
</Dialog>
