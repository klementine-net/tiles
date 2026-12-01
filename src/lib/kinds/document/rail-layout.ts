/**
 * Where each thread sits in the margin rail beside the paper (after roughdraft's
 * `resolveAnchoredRailLayouts`, MIT, github.com/Lex-Inc/roughdraft): every thread wants the height of its passage; the
 * selected one gets exactly that, and the others yield outward from it (those above move up, those
 * below move down), never overlapping, `gap` apart. If the top one ends up above the rail, the
 * whole stack moves down. Pure, so it is tested without a DOM.
 */
export type RailItem = { key: string; anchorTop: number };
export type RailLayout = { key: string; top: number; bottom: number; height: number };

export function railLayout(
	items: RailItem[],
	heights: Record<string, number>,
	activeKey: string | null,
	gap = 12,
	defaultHeight = 96
): RailLayout[] {
	if (items.length === 0) return [];
	const sorted = [...items].sort((a, b) => a.anchorTop - b.anchorTop);
	const found = activeKey ? sorted.findIndex((i) => i.key === activeKey) : -1;
	const active = Math.max(0, found);
	const height = (i: RailItem) => heights[i.key] || defaultHeight;
	const out = new Array<RailLayout>(sorted.length);

	const pinned = sorted[active];
	out[active] = {
		key: pinned.key,
		top: pinned.anchorTop,
		bottom: pinned.anchorTop + height(pinned),
		height: height(pinned)
	};
	for (let i = active - 1; i >= 0; i--) {
		const h = height(sorted[i]);
		const top = Math.min(sorted[i].anchorTop, out[i + 1].top - gap - h);
		out[i] = { key: sorted[i].key, top, bottom: top + h, height: h };
	}
	for (let i = active + 1; i < sorted.length; i++) {
		const h = height(sorted[i]);
		const top = Math.max(sorted[i].anchorTop, out[i - 1].bottom + gap);
		out[i] = { key: sorted[i].key, top, bottom: top + h, height: h };
	}
	const shift = out[0].top < 0 ? -out[0].top : 0;
	return shift ? out.map((l) => ({ ...l, top: l.top + shift, bottom: l.bottom + shift })) : out;
}
