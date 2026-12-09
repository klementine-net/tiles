<script lang="ts">
	import Signpost from 'phosphor-svelte/lib/Signpost';
	import WarningCircle from 'phosphor-svelte/lib/WarningCircle';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button, buttonVariants } from '#lib/registry/ui/button/index.js';
	import {
		Empty,
		EmptyContent,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import Bar from '#lib/components/bar.svelte';
	import ReportBlock from './_lib/components/report-block.svelte';
	import { ProblemReport } from './_lib/report.svelte.js';

	// Inside the window (the root layout still stands): an address that is nothing here, with the
	// way back, or a failure on the way, with the reload. MECE on the status: 404, else.
	const notFound = $derived(page.status === 404);
	// The words come from the error's code when it has one, never from its message.
	const description = $derived(
		notFound
			? m.error_not_found_description()
			: page.error?.code
				? errorText(page.error.code)
				: m.error_page_description()
	);
	const title = $derived(notFound ? m.error_not_found_title() : m.error_title());
	// A failure can be reported from here, with its reference (docs/frame.md, Reporting a problem).
	const report = new ProblemReport();
</script>

<svelte:head><title>{title} · {m.brand()}</title></svelte:head>

<div class="column">
	{#if notFound}
		<!-- not found: nothing lives at this address -->
		<Empty role="status" class="py-16">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><Signpost aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{title}</EmptyTitle>
				<EmptyDescription>{description}</EmptyDescription>
			</EmptyHeader>
			<EmptyContent>
				<a href={resolve('/')} class={buttonVariants({ variant: 'secondary', size: 'sm' })}
					>{m.error_home()}</a
				>
			</EmptyContent>
		</Empty>
	{:else}
		<!-- error: something failed on the way; the reload starts over -->
		<Empty role="alert" class="py-16">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="sky"><WarningCircle aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{title}</EmptyTitle>
				<EmptyDescription>{description}</EmptyDescription>
				{#if page.error?.id}
					<!-- the reference to quote when asking for help; the log has the details -->
					<EmptyDescription class="text-caption select-all"
						>{m.error_reference({ id: page.error.id })}</EmptyDescription
					>
				{/if}
			</EmptyHeader>
			<EmptyContent>
				<Button variant="secondary" size="sm" onclick={() => location.reload()}
					>{m.error_reload()}</Button
				>
				<Button
					variant="quiet"
					size="sm"
					aria-busy={report.making || undefined}
					onclick={() => report.make(page.error?.id)}>{m.report_problem()}</Button
				>
			</EmptyContent>
		</Empty>
		{#if report.text !== null}
			<!-- the report, whole, before anything is copied -->
			<ReportBlock text={report.text} />
		{/if}
	{/if}
</div>
{#if page.data.viewer?.kind !== 'signed-out'}
	<!-- the body says what happened; the bar under it only shows the way back -->
	<Bar trail={[{ href: resolve('/'), label: m.home_title() }]} />
{/if}

<style>
	.column {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 22px 30px 60px;
	}
	.column > :global(*) {
		max-width: 46.5rem;
		margin-inline: auto;
	}
</style>
