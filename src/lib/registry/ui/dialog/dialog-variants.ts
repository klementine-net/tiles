import { tv } from '#lib/utils.js';

/*
 * One owner of the centred dialog's geometry and motion, shared by Dialog, AlertDialog and
 * CommandDialog. It is the Drawer's surface, centred: the same veil, the
 * same layer surface (bg-layer) on the float shadow with all corners at xl 28, the same rise.
 *
 * Motion (bits-ui sets data-starting-style / data-ending-style and waits for the transitions):
 *   in   the surface rises 16px while it fades in, calm 320ms on settle; the veil fades with it.
 *   out  it sinks the same 16px while it fades out, base 220ms: leaving is quicker than arriving.
 *   Reduced motion drops the travel (motion-safe:) and keeps the fade; the tokens shorten it.
 * Tailwind v4's translate-* writes the `translate` property, so that is what is transitioned.
 */
export const dialogVariants = tv({
	slots: {
		overlay: [
			'fixed inset-0 z-50 bg-veil backdrop-blur-veil',
			/* reduced transparency: no blur, the ground nearly opaque */
			'reduced-transparency:bg-ground/95 reduced-transparency:backdrop-blur-none',
			'transition-opacity duration-(--dur-calm) ease-settle',
			'data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-(--dur-base)'
		],
		content: [
			/* centred without a transform (inset-0 + m-auto + h-fit), so `translate` is free for motion */
			'fixed inset-0 z-50 m-auto flex h-fit max-h-[calc(100%-calc(var(--spacing)*16))] w-[calc(100%-calc(var(--spacing)*8))] max-w-(--narrow-column,440px) flex-col gap-5 overflow-y-auto overscroll-contain',
			'@container/dialog rounded-xl bg-layer p-6 text-cream-ink shadow-float outline-none',
			/* a layer: the neutral steps inside re-base on it (see the Popover's floatingSurface) */
			'[--surface:var(--layer-surface)] [--cream-strong:var(--layer-strong)]',
			'transition-[opacity,translate] duration-(--dur-calm) ease-settle',
			'data-starting-style:opacity-0 motion-safe:data-starting-style:translate-y-4',
			'data-ending-style:opacity-0 motion-safe:data-ending-style:translate-y-4 data-ending-style:duration-(--dur-base)',
			/* room for the close button beside the title */
			'[&:has(>[data-slot=dialog-close-button])_[data-slot$=dialog-header]]:pe-10'
		],
		header: 'flex flex-col gap-1.5',
		/* balanced titles; descriptions wrap without orphans and hyphenate long German compounds */
		title: 'text-title text-balance text-cream-ink',
		description: 'text-body text-pretty hyphens-auto [overflow-wrap:break-word] text-cream-ink-2',
		/*
		 * Actions: stacked full width, the committing one on top (DOM order: dismiss first, commit
		 * last), until the dialog is 352px wide; from there one row at the end.
		 */
		footer: 'flex flex-col-reverse gap-2 pt-1 @min-[22rem]/dialog:flex-row @min-[22rem]/dialog:justify-end',
		close: 'absolute top-3 end-3'
	}
});
