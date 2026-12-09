<script lang="ts">
	import CopyBlock from '#lib/components/copy-block.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { REPORT_PAGE } from '#lib/report.js';
	import { cn } from '#lib/utils.js';

	/**
	 * A report of a problem, shown whole before anything leaves: the report with its Copy key,
	 * then the address of the form it is pasted into. The address is copied, not opened: the
	 * desktop window opens no address but the app's own. `text` comes from `ProblemReport`
	 * (`report.svelte.ts`).
	 */
	let { text, class: className }: { text: string; class?: string } = $props();
	const id = $props.id();
</script>

<div class={cn('flex w-full flex-col gap-4 text-left', className)} data-testid="report">
	<div class="flex flex-col gap-1.5">
		<p id="{id}-what" class="text-label text-cream-ink-2">{m.report_read()}</p>
		<CopyBlock describedby="{id}-what" {text} />
	</div>
	<div class="flex flex-col gap-1.5">
		<p id="{id}-where" class="text-label text-cream-ink-2">{m.report_where()}</p>
		<CopyBlock describedby="{id}-where" text={REPORT_PAGE} />
	</div>
</div>
