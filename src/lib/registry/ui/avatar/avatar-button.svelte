<script lang="ts" module>
	import { tv } from '#lib/utils.js';

	/*
	 * The avatar stays flat (its tinted block is its shape); while pressed it gives a little
	 * (scale 0.97, in on press 80ms, out on quick 140ms, the Button's timing). The ::before stretches the hit area to 44px without moving the layout.
	 * With a status ring the focus outline moves out past it.
	 */
	// Written out in full (no template strings) so Tailwind's scanner sees every class.
	export const avatarButtonVariants = tv({
		base: [
			'relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center rounded-full',
			'before:absolute before:left-1/2 before:top-1/2 before:size-[max(100%,var(--spacing)*11)] before:-translate-1/2 before:rounded-full',
			'disabled:cursor-not-allowed disabled:opacity-45',
			'has-data-[ring=true]:outline-offset-[6px]',
			'[&>[data-slot=avatar]]:transition-[scale] [&>[data-slot=avatar]]:duration-(--dur-quick) [&>[data-slot=avatar]]:ease-settle',
			'[&:enabled:active>[data-slot=avatar]]:duration-(--dur-press) motion-safe:[&:enabled:active>[data-slot=avatar]]:scale-[0.97]'
		]
	});
</script>

<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	/**
	 * AvatarButton: an Avatar you can press, e.g. the account in the Planner header. Drawn at the
	 * avatar's size, 44px to touch, flat, giving a little when pressed. Give it an aria-label that
	 * names the action and the person („Konto: Ada Lovelace“); the avatar inside is decorative.
	 *
	 * @example
	 * <AvatarButton aria-label="Konto: Ada Lovelace">
	 * 	<Avatar><AvatarFallback>AL</AvatarFallback></Avatar>
	 * </AvatarButton>
	 */
	let {
		ref = $bindable(null),
		class: className,
		type = 'button',
		children,
		...restProps
	}: HTMLButtonAttributes & { ref?: HTMLButtonElement | null } = $props();
</script>

<button
	bind:this={ref}
	data-slot="avatar-button"
	{type}
	class={cn(avatarButtonVariants(), className)}
	{...restProps}
>
	{@render children?.()}
</button>
