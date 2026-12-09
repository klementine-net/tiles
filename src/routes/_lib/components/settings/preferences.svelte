<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import { Copier } from '#lib/clipboard.svelte.js';
	import { LIMITS } from '#lib/errors.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, locales, setLocale } from '#lib/paraglide/runtime.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { THEMES, type Theme } from '#lib/shell/appearance.js';
	import { RELEASES_PAGE } from '#lib/update.js';
	import { appearance } from '../../appearance.svelte.js';
	import { ProblemReport } from '../../report.svelte.js';
	import { reloadInto } from '../../settings.js';
	import { updates } from '../../updates.svelte.js';
	import ReportBlock from '../report-block.svelte';
	import {
		Field,
		FieldContent,
		FieldDescription,
		FieldSeparator,
		FieldTitle
	} from '#lib/registry/ui/field/index.js';

	/**
	 * Settings › General: what belongs to this person and this device, not to a workspace. Rows
	 * for the person's name (kept on Enter or when the field is left; Escape drops the change),
	 * the appearance (as the rail's key, with System), the language (Paraglide's cookie; the
	 * reload comes back to this section), Sign out once there is sign-in, and which version this
	 * is. A copy somebody downloaded also says there when a newer version is out, with the link
	 * to its download, and has a last row that turns the looking off (`updates.svelte.ts`).
	 * Before that row, „Report a problem“ puts a report together and shows it whole, to be
	 * copied into the form on GitHub; nothing is sent from here (`report.svelte.ts`).
	 * `name` is the name the database knows the person by; undefined while it loads.
	 */
	let { signedIn, name }: { signedIn: boolean; name: string | undefined } = $props();
	const client = useConvexClient();

	// What the name field holds: the person's name until they type, then what they typed.
	let draft = $state<string | null>(null);
	let saving = $state(false);
	let nameError = $state<string | null>(null);

	async function keepName() {
		if (draft === null || saving) return;
		const next = draft.trim();
		if (next === name) {
			draft = null;
			nameError = null;
			return;
		}
		saving = true;
		nameError = null;
		try {
			await client.mutation(api.account.rename, { name: next });
			draft = null;
		} catch (e) {
			const code = codeOf(e);
			nameError =
				code === 'name_invalid'
					? m.settings_name_invalid({ max: LIMITS.personName })
					: errorText(code);
		} finally {
			saving = false;
		}
	}
	// The link to a newer version's download: copied, because the desktop window opens no
	// address but the app's own.
	const link = new Copier();
	const report = new ProblemReport();
	const LANGUAGE_NAMES: Readonly<Record<string, string>> = { en: 'English', de: 'Deutsch' };
	const THEME_NAMES: Readonly<Record<Theme, () => string>> = {
		system: m.theme_system,
		light: m.theme_light,
		dark: m.theme_dark
	};
</script>

<section class="flex flex-col gap-6" aria-labelledby="general-title">
	<header class="flex flex-col gap-1">
		<h2 id="general-title" class="text-headline">{m.settings_general()}</h2>
		<p class="text-body text-cream-ink-2">{m.settings_general_body()}</p>
	</header>
	<Field orientation="horizontal" aria-labelledby="name-title">
		<FieldContent>
			<FieldTitle id="name-title">{m.settings_name()}</FieldTitle>
			<FieldDescription>{m.settings_name_body()}</FieldDescription>
		</FieldContent>
		<div class="flex w-60 flex-col gap-1.5">
			{#if name === undefined}
				<!-- loading: the field's geometry -->
				<Skeleton class="h-9 w-full" aria-hidden="true" />
			{:else}
				<Input
					size="sm"
					value={draft ?? name}
					aria-labelledby="name-title"
					aria-invalid={nameError ? true : undefined}
					aria-describedby={nameError ? 'name-error' : undefined}
					aria-busy={saving || undefined}
					maxlength={LIMITS.personName}
					autocomplete="name"
					spellcheck="false"
					oninput={(event: Event) => (draft = (event.currentTarget as HTMLInputElement).value)}
					onblur={keepName}
					onkeydown={(event: KeyboardEvent) => {
						if (event.isComposing) return;
						if (event.key === 'Enter') {
							event.preventDefault();
							void keepName();
						} else if (event.key === 'Escape' && draft !== null) {
							// The change is dropped; the dialog stays open.
							event.preventDefault();
							event.stopPropagation();
							draft = null;
							nameError = null;
						}
					}}
				/>
				<!-- error: the name was not kept; the field keeps what was typed, to be put right -->
				{#if nameError}
					<p id="name-error" role="alert" class="text-caption text-danger-ink">{nameError}</p>
				{/if}
			{/if}
		</div>
	</Field>
	<FieldSeparator />
	<Field orientation="horizontal" aria-labelledby="appearance-title">
		<FieldContent>
			<FieldTitle id="appearance-title">{m.settings_appearance()}</FieldTitle>
			<FieldDescription>{m.settings_appearance_body()}</FieldDescription>
		</FieldContent>
		<div class="flex gap-1">
			{#each THEMES as theme (theme)}
				<Button
					size="sm"
					variant={appearance.theme === theme ? 'secondary' : 'quiet'}
					aria-pressed={appearance.theme === theme}
					onclick={() => appearance.set(theme)}>{THEME_NAMES[theme]()}</Button
				>
			{/each}
		</div>
	</Field>
	<FieldSeparator />
	<Field orientation="horizontal" aria-labelledby="language-title">
		<FieldContent>
			<FieldTitle id="language-title">{m.language()}</FieldTitle>
			<FieldDescription>{m.settings_language_body()}</FieldDescription>
		</FieldContent>
		<div class="flex gap-1">
			{#each locales as code (code)}
				<Button
					size="sm"
					variant={getLocale() === code ? 'secondary' : 'quiet'}
					aria-pressed={getLocale() === code}
					lang={code}
					onclick={() => code !== getLocale() && reloadInto('general', () => setLocale(code))}
					>{LANGUAGE_NAMES[code] ?? code}</Button
				>
			{/each}
		</div>
	</Field>
	{#if signedIn}
		<FieldSeparator />
		<Field orientation="horizontal" aria-labelledby="sign-out-title">
			<FieldContent>
				<FieldTitle id="sign-out-title">{m.sign_out()}</FieldTitle>
				<FieldDescription>{m.settings_sign_out_body()}</FieldDescription>
			</FieldContent>
			<form method="POST" action="/auth/logout">
				<Button type="submit" size="sm" variant="secondary">{m.sign_out()}</Button>
			</form>
		</Field>
	{/if}
	<FieldSeparator />
	<Field orientation="horizontal" aria-labelledby="about-title">
		<FieldContent>
			<FieldTitle id="about-title">{m.settings_about()}</FieldTitle>
			<FieldDescription>{m.settings_about_body()}</FieldDescription>
		</FieldContent>
		<div class="flex w-60 flex-col items-end gap-1.5 text-right">
			<p class="text-label whitespace-nowrap text-cream-ink-2">
				{m.settings_version({ version: __APP_VERSION__, commit: __APP_COMMIT__ })}
			</p>
			{#if updates.latest}
				<!-- a newer version is out: which one, and the link to its download -->
				<p class="text-label text-cream-ink" data-testid="update-newer">
					{m.update_newer({ latest: updates.latest })}
				</p>
				{#if link.failed}
					<!-- the clipboard refused: the address itself, one click selects all of it -->
					<p class="w-full rounded-sm bg-cream-recess p-2 text-caption wrap-anywhere select-all">
						{RELEASES_PAGE}
					</p>
					<p role="alert" class="text-caption text-danger-ink">{m.copy_failed()}</p>
				{/if}
				<Button size="sm" variant="secondary" onclick={() => link.copy(RELEASES_PAGE)}>
					{link.copied ? m.action_copied() : m.action_copy_link()}
				</Button>
			{:else if updates.current}
				<!-- asked, and this is the newest -->
				<p class="text-caption text-cream-ink-2">{m.update_current()}</p>
			{/if}
			<!-- not asked, or the ask failed: the version alone -->
		</div>
	</Field>
	<FieldSeparator />
	<Field orientation="horizontal" aria-labelledby="report-title">
		<FieldContent>
			<FieldTitle id="report-title">{m.report_problem()}</FieldTitle>
			<FieldDescription>{m.settings_report_body()}</FieldDescription>
		</FieldContent>
		<Button
			size="sm"
			variant="secondary"
			aria-busy={report.making || undefined}
			onclick={() => report.make()}>{m.report_problem()}</Button
		>
	</Field>
	{#if report.text !== null}
		<!-- the report, whole, before anything is copied -->
		<ReportBlock text={report.text} />
	{/if}
	{#if updates.offered}
		<!-- only a copy somebody downloaded looks for new versions; the person may turn it off -->
		<FieldSeparator />
		<Field orientation="horizontal" aria-labelledby="updates-title">
			<FieldContent>
				<FieldTitle id="updates-title">{m.settings_updates()}</FieldTitle>
				<FieldDescription>{m.settings_updates_body()}</FieldDescription>
			</FieldContent>
			<div class="flex gap-1">
				<Button
					size="sm"
					variant={updates.on ? 'secondary' : 'quiet'}
					aria-pressed={updates.on}
					onclick={() => updates.set(true)}>{m.settings_updates_on()}</Button
				>
				<Button
					size="sm"
					variant={updates.on ? 'quiet' : 'secondary'}
					aria-pressed={!updates.on}
					onclick={() => updates.set(false)}>{m.settings_updates_off()}</Button
				>
			</div>
		</Field>
	{/if}
</section>
