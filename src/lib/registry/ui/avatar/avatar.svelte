<script lang="ts" module>
	import { tv } from '#lib/utils.js';

	/*
	 * The root draws no colour itself. `variant` writes the block's colours into variables that
	 * AvatarFallback paints, so a loaded photo sits on nothing: no tinted fringe around its edge.
	 *   --avatar-bg     the family's block (the strong step; the block itself for charcoal)
	 *   --avatar-ink    the family's own ink for the initials
	 *   --avatar-ring   the status ring (cream ink; set it inside a charcoal block)
	 *
	 * The ring is a ::before 2px outside the edge with a 2px gap, so it never covers the face
	 * and needs no knowledge of the surface behind it. It settles in from 115% (base, settle);
	 * under reduced motion it only fades.
	 */
	export const avatarVariants = tv({
		base: [
			'relative inline-flex shrink-0 select-none rounded-full align-middle [--avatar-ring:var(--cream-ink)]',
			'before:pointer-events-none before:absolute before:-inset-1 before:rounded-full before:border-2 before:border-(--avatar-ring)',
			'before:scale-[1.15] before:opacity-0 before:transition-[scale,opacity] before:duration-(--dur-base) before:ease-settle motion-reduce:before:scale-100',
			'data-[ring=true]:before:scale-100 data-[ring=true]:before:opacity-100',

		],
		variants: {
			variant: {
				/** The warm block; the default (e.g. the account avatar in a header). */
				butter:
					'[--avatar-bg:var(--butter-strong)] [--avatar-ink:var(--butter-ink)]',
				sky: '[--avatar-bg:var(--sky-strong)] [--avatar-ink:var(--sky-ink)]',
				cream: '[--avatar-bg:var(--cream-strong)] [--avatar-ink:var(--cream-ink)]',
				/** The contrast block. Never hashed onto a name; set it on purpose, one per view. */
				charcoal:
					'[--avatar-bg:var(--charcoal-surface)] [--avatar-ink:var(--charcoal-ink)]'
			},
			size: {
				/* The ring scales down with the smallest avatar: 1.5px with a 1.5px gap. */
				xs: 'before:-inset-[3px] before:border-[1.5px]',
				sm: '',
				default: '',
				lg: ''
			}
		},
		defaultVariants: { variant: 'butter', size: 'default' }
	});
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { Avatar as AvatarPrimitive, type AvatarImageLoadingStatus } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { AvatarState, setAvatar } from './context.svelte.js';
	import { avatarSizeVariants, type AvatarSize } from './variants.js';
	import type { AvatarVariant } from './tint.js';

	/**
	 * Avatar (bits-ui Avatar): a person as a round tinted block with their initials, or their
	 * photo once it has loaded. Compose it from AvatarImage and AvatarFallback.
	 *
	 * - `variant` picks the block: butter (default), sky, cream, charcoal. For a person use
	 *   `avatarTint(name)`, a stable hash of the name, never their position in a list.
	 * - `size`: xs 24, sm 32, default 36, lg 48. At xs the fallback shows one initial („M“ for
	 *   „MW“): two letters are too many at 24px.
	 * - `ring` draws the status ring (2px ink, 2px gap): this person is selected, e.g. the list
	 *   is filtered to them. It settles in when it turns on.
	 * - The photo fades in over the block when it has loaded; the box never changes size.
	 *   AvatarFallback holds its initials back for `delayMs` so a fast photo never flashes them;
	 *   initials that did show fade out before the photo fades in, so they never shine through.
	 *
	 * Not interactive. For the account button wrap it in AvatarButton; for several people use
	 * AvatarGroup.
	 *
	 * @example
	 * <Avatar variant={avatarTint('Jonas Becker')}>
	 * 	<AvatarImage src={photo} alt="" />
	 * 	<AvatarFallback>{avatarInitials('Jonas Becker')}</AvatarFallback>
	 * </Avatar>
	 */
	let {
		ref = $bindable(null),
		loadingStatus = $bindable('loading'),
		class: className,
		variant = 'butter',
		size = 'default',
		ring = false,
		onLoadingStatusChange,
		children,
		...restProps
	}: Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & {
		ref?: HTMLElement | null;
		/** The photo's loading state; bindable. Set "loaded" only if the image is known to be cached. */
		loadingStatus?: AvatarImageLoadingStatus;
		onLoadingStatusChange?: (status: AvatarImageLoadingStatus) => void;
		/** The block: butter (default), sky, cream, charcoal; `avatarTint(name)` for a person. */
		variant?: AvatarVariant;
		size?: AvatarSize;
		/** The status ring: this person is selected. */
		ring?: boolean;
		children?: Snippet;
	} = $props();

	setAvatar(
		new AvatarState(
			() => loadingStatus,
			() => size
		)
	);
</script>

<AvatarPrimitive.Root bind:ref bind:loadingStatus {onLoadingStatusChange}>
	{#snippet child({ props })}
		<!-- A span, not bits-ui's div, so an avatar is valid inside a button or a sentence. -->
		<span
			{...props}
			data-slot="avatar"
			data-variant={variant}
			data-size={size}
			data-ring={ring}
			class={cn(avatarSizeVariants({ size }), avatarVariants({ variant, size }), className)}
			{...restProps}
		>
			{@render children?.()}
		</span>
	{/snippet}
</AvatarPrimitive.Root>
