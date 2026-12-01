import { getContext, hasContext, setContext } from 'svelte';

/*
 * Shared between the CardSwipe parts. Not exported from index.ts: the parts are the API.
 *
 * The root owns the gesture. CardSwipeContent hands it the element to move; each CardSwipeUnder
 * registers the zone it draws, which is also what turns that zone on: a zone without an
 * under-layer can never arm, and dragging toward it only rubber-bands.
 */

/**
 * Where a swipe can land, mutually exclusive: a short swipe right, a long swipe right, a swipe
 * left. What each one means is the caller's (Planner: Jetzt, Erledigt, Papierkorb).
 */
export type CardSwipeZone = 'right' | 'far-right' | 'left';

/** Which way the card is displaced right now; `null` at rest. */
export type CardSwipeDirection = 'right' | 'left' | null;

/** The gesture's phase, mutually exclusive: at rest, under the finger, springing back, gone. */
export type CardSwipePhase = 'idle' | 'dragging' | 'settling' | 'leaving';

export const ZONE_SIDE: Record<CardSwipeZone, 'right' | 'left'> = {
	right: 'right',
	'far-right': 'right',
	left: 'left'
};

/** How far along its side a zone sits: a far zone is reached through the near one. */
export const ZONE_RANK: Record<CardSwipeZone, number> = { right: 1, 'far-right': 2, left: 1 };

const ROOT = Symbol('planner-ui.card-swipe');

export type CardSwipeContext = {
	readonly direction: CardSwipeDirection;
	readonly zone: CardSwipeZone | null;
	readonly phase: CardSwipePhase;
	/** The first zone on a side: the one whose label fades in before anything is armed. */
	lead(side: 'right' | 'left'): CardSwipeZone | null;
	/** Called by CardSwipeUnder; returns the deregistration. */
	registerZone(zone: CardSwipeZone, el: HTMLElement): () => void;
	/** Called by CardSwipeContent; returns the deregistration. */
	registerContent(el: HTMLElement): () => void;
};

export function setCardSwipe(ctx: CardSwipeContext) {
	setContext(ROOT, ctx);
}

export function getCardSwipe(part: string): CardSwipeContext {
	if (!hasContext(ROOT)) throw new Error(`<${part}> must be used inside <CardSwipe>`);
	return getContext(ROOT);
}
