const FOCUSABLE =
	'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * focusNextCard: call it right before a card leaves a list (ticked, swiped, deleted). If focus is
 * inside that card, it moves to the next card in document order, or the previous one when the
 * leaving card was the last. Otherwise it does nothing, so pointer users are never yanked around.
 *
 * Focus lands on the same kind of control it was on: ticking with the keyboard moves you to the
 * next done circle, so a run of ticks is Space, Space, Space. CardSwipe calls it itself.
 *
 * Entries are CardSwipe roots, or Cards outside any CardSwipe. The search covers the nearest
 * `[data-card-scope]` ancestor (one per screen, spanning all bands), else the whole document.
 * Entries that are already leaving (`data-leaving`, or inside an `inert` outro) are skipped.
 *
 * @returns whether focus was moved.
 *
 * @example
 * function tick(e: Entry, el: HTMLElement) { focusNextCard(el); e.done = true; }
 */
export function focusNextCard(from: Element): boolean {
	const entry = from.closest('[data-slot="card-swipe"]') ?? from.closest('[data-slot="card"]');
	if (!(entry instanceof HTMLElement)) return false;
	const active = entry.ownerDocument.activeElement;
	if (!(active instanceof HTMLElement) || !entry.contains(active)) return false;

	const slot = entry.dataset.slot!;
	const scope = entry.closest('[data-card-scope]') ?? entry.ownerDocument.body;
	const entries = Array.from(scope.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)).filter(
		(el) =>
			el === entry ||
			(!el.closest('[data-leaving], [inert]') &&
				// a Card inside a CardSwipe is that swipe's, not an entry of its own
				!(slot === 'card' && el.closest('[data-slot="card-swipe"]')))
	);
	const i = entries.indexOf(entry);
	const target = entries[i + 1] ?? entries[i - 1];
	if (!target) return false;

	const activeSlot = active === entry ? undefined : active.dataset.slot;
	const same = activeSlot ? target.querySelector<HTMLElement>(`[data-slot="${activeSlot}"]`) : null;
	const next = same ?? (target.tabIndex >= 0 ? target : target.querySelector<HTMLElement>(FOCUSABLE));
	if (!next) return false;
	next.focus();
	return true;
}
