<script lang="ts">
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Dialog,
		DialogClose,
		DialogContent,
		DialogFooter,
		DialogHeader,
		DialogTitle
	} from '#lib/registry/ui/dialog/index.js';
	import { Field, FieldError, FieldLabel } from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';

	/**
	 * A dialog that asks for one name (a project's, an artifact's title) and saves it. It stays
	 * open while the save runs and when it fails, with the reason under the field; Escape, the
	 * veil and Cancel leave without saving.
	 *
	 * @example
	 * <NameDialog bind:open title="Rename" label="Title" action="Save" value={title} {onsave} />
	 */
	let {
		open = $bindable(false),
		title,
		label,
		action,
		value = '',
		maxlength,
		returnFocus,
		onsave
	}: {
		open?: boolean;
		/** The dialog's heading: what is being named. */
		title: string;
		/** The field's label. */
		label: string;
		/** The word on the saving key. */
		action: string;
		/** The name as it is now; empty for a new one. */
		value?: string;
		maxlength: number;
		/** What gets the focus back when the dialog closes (the key that opened it). */
		returnFocus?: () => HTMLElement | null;
		/** Saves the name. A rejection keeps the dialog open and shows why. */
		onsave: (name: string) => Promise<void>;
	} = $props();

	const id = $props.id();
	let name = $state('');
	let saving = $state(false);
	let error = $state<string | null>(null);

	// Every opening starts from the current name, with no old error.
	$effect(() => {
		if (open) {
			name = value;
			error = null;
		}
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving || !name.trim()) return;
		saving = true;
		error = null;
		try {
			await onsave(name.trim());
			open = false;
		} catch (e) {
			error = errorText(codeOf(e));
		} finally {
			saving = false;
		}
	}
</script>

<Dialog bind:open>
	<DialogContent
		aria-describedby={undefined}
		onCloseAutoFocus={(event) => {
			const target = returnFocus?.();
			if (!target) return;
			event.preventDefault();
			target.focus();
		}}
	>
		<form class="flex flex-col gap-5" onsubmit={save}>
			<DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
			<Field>
				<FieldLabel for="{id}-name">{label}</FieldLabel>
				<Input
					id="{id}-name"
					bind:value={name}
					{maxlength}
					autocomplete="off"
					aria-invalid={error ? true : undefined}
					onfocus={(e) => e.currentTarget.select()}
				/>
				{#if error}<FieldError>{error}</FieldError>{/if}
			</Field>
			<DialogFooter>
				<DialogClose>
					{#snippet child({ props })}
						<Button {...props} type="button" disabled={saving}>{m.action_cancel()}</Button>
					{/snippet}
				</DialogClose>
				<Button type="submit" variant="primary" loading={saving} disabled={!name.trim()}
					>{action}</Button
				>
			</DialogFooter>
		</form>
	</DialogContent>
</Dialog>
