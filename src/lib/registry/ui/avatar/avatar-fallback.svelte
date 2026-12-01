<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { Avatar as AvatarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { getAvatar } from './context.svelte.js';

	/**
	 * AvatarFallback: the tinted block and the initials on it, in the family's own ink.
	 *
	 * The block is there from the first frame (it is also the placeholder while a photo loads).
	 * The initials are not: with an AvatarImage present they wait `delayMs` (600ms, the
	 * system's linger) and fade in only if the photo is still loading, so a fast photo never
	 * flashes letters. Without an image, or once it has failed, they show at once.
	 * When the photo arrives the initials fade out first (quick 140ms) and the photo fades in
	 * after them over the plain block, so no letters ever show through it; the block goes once
	 * the photo is in.
	 *
	 * At the xs size (24px) only the first initial shows („M“ for „MW“), so every small avatar
	 * gets it whatever its caller passes; from sm up both show. Text children only: an icon
	 * passed as children is left alone.
	 *
	 * @example
	 * <AvatarFallback>{avatarInitials('Ada Lovelace')}</AvatarFallback>
	 */
	let {
		ref = $bindable(null),
		class: className,
		delayMs = 600,
		children,
		...restProps
	}: Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & {
		ref?: HTMLElement | null;
		/** How long the initials wait for a photo before showing. */
		delayMs?: number;
		children?: Snippet;
	} = $props();

	const avatar = getAvatar('AvatarFallback');

	// Armed only if the photo has not arrived when the delay runs out. Once armed the initials
	// stay until the photo arrives (then they fade out before it fades in).
	let waited = $state(false);
	$effect(() => {
		const timer = setTimeout(() => (waited = avatar.status !== 'loaded'), delayMs);
		return () => clearTimeout(timer);
	});

	// No image or a failed one: at once. A loading image: only after the delay. A loaded one:
	// never (they fade out before the photo fades in).
	const shown = $derived(!avatar.hasImage || avatar.status === 'error' || waited);
	const visible = $derived(shown && avatar.status !== 'loaded');
	// Tell the photo whether it has to wait for the initials. `waited` is settled long before the
	// photo arrives, so the photo reads it in the same frame it appears.
	$effect(() => {
		avatar.initialsShown = avatar.hasImage && waited;
	});
	const single = $derived(avatar.size === 'xs');
</script>

<AvatarPrimitive.Fallback bind:ref>
	{#snippet child({ props })}
		<!-- bits-ui hides the fallback with display:none once loaded; it fades out instead. -->
		{@const { style: _hidden, ...fallbackProps } = props}
		<span
			{...fallbackProps}
			data-slot="avatar-fallback"
			class={cn(
				'absolute inset-0 grid place-items-center overflow-hidden rounded-full bg-(--avatar-bg) text-(--avatar-ink)',
				'transition-opacity duration-(--dur-quick) ease-settle',
				'data-[status=loaded]:opacity-0 data-[status=loaded]:delay-[calc(var(--dur-quick)+var(--dur-calm))]',
				className
			)}
			{...restProps}
		>
			<!--
				One initial at xs: the span's own text is drawn at size 0 and only its first letter at the
				caption size (::first-letter takes the whole grapheme, „Ö“ with its combining mark).
				In: base on settle; out: quick on exit.
			-->
			<span
				data-slot="avatar-initials"
				data-visible={visible}
				data-single={single || undefined}
				class={cn(
					'leading-none opacity-0 transition-opacity duration-(--dur-quick) ease-exit',
					'data-[visible=true]:opacity-100 data-[visible=true]:duration-(--dur-base) data-[visible=true]:ease-settle',
					'data-single:[&:not(:has(*))]:text-[0px] data-single:[&:not(:has(*))]:first-letter:text-[length:var(--text-caption)]'
				)}
			>
				{@render children?.()}
			</span>
		</span>
	{/snippet}
</AvatarPrimitive.Fallback>
