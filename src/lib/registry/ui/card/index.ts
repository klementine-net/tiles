import Root, { cardVariants, type CardVariant } from './card.svelte';
import Content from './card-content.svelte';
import Meta from './card-meta.svelte';
import Time from './card-time.svelte';
import Title from './card-title.svelte';
import Sub from './card-sub.svelte';
import Action from './card-action.svelte';
import Swipe, {
	CARD_SWIPE_THRESHOLDS,
	type CardSwipeThresholds,
	type CardSwipeVia
} from './card-swipe.svelte';
import SwipeUnder from './card-swipe-under.svelte';
import SwipeContent from './card-swipe-content.svelte';
import { cardEnter, cardLeave, cardReflow } from './card-motion.js';
import { focusNextCard } from './card-focus.js';
import type { CardSwipeZone, CardSwipeDirection, CardSwipePhase } from './context.js';

export {
	Root,
	Content,
	Meta,
	Time,
	Title,
	Sub,
	Action,
	Swipe,
	SwipeUnder,
	SwipeContent,
	//
	Root as Card,
	Content as CardContent,
	Meta as CardMeta,
	Time as CardTime,
	Title as CardTitle,
	Sub as CardSub,
	Action as CardAction,
	Swipe as CardSwipe,
	SwipeUnder as CardSwipeUnder,
	SwipeContent as CardSwipeContent,
	cardVariants,
	cardEnter,
	cardLeave,
	cardReflow,
	focusNextCard,
	CARD_SWIPE_THRESHOLDS,
	type CardVariant,
	type CardSwipeThresholds,
	type CardSwipeVia,
	type CardSwipeZone,
	type CardSwipeDirection,
	type CardSwipePhase
};
