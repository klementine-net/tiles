<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, locales, setLocale } from '#lib/paraglide/runtime.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { THEMES, type Theme } from '#lib/shell/appearance.js';
	import { appearance } from '../../appearance.svelte.js';
	import { reloadInto } from '../../settings.js';
	import {
		Field,
		FieldContent,
		FieldDescription,
		FieldSeparator,
		FieldTitle
	} from '#lib/registry/ui/field/index.js';

	/**
	 * Settings › General: what belongs to this person and this device, not to a workspace. Rows
	 * for the appearance (as the rail's key, with System), the language (Paraglide's cookie; the
	 * reload comes back to this section), Sign out once there is sign-in, and which version this
	 * is.
	 */
	let { signedIn }: { signedIn: boolean } = $props();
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
		<p class="text-label whitespace-nowrap text-cream-ink-2">
			{m.settings_version({ version: __APP_VERSION__, commit: __APP_COMMIT__ })}
		</p>
	</Field>
</section>
