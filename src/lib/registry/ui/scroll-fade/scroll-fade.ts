import type { Attachment } from 'svelte/attachments';

/** Which edges of a scroller have more content beyond them. */
export type ScrollEdges = { start: boolean; end: boolean };

/**
 * scrollEdges: watches which vertical edges of `node` have more content beyond them and calls
 * `onChange` with `{ start, end }` now and whenever that changes: on scroll, when the scroller or
 * its content changes size, when rows are added, removed or hidden. A box that fits is
 * `{ start: false, end: false }`. Returns the cleanup.
 *
 * For a component that needs the edges as state of its own (CommandList's `data-at-start`);
 * everything else uses the `scrollFade()` attachment.
 */
export function scrollEdges(node: HTMLElement, onChange: (edges: ScrollEdges) => void): () => void {
	let last: ScrollEdges | null = null;
	const update = () => {
		const start = node.scrollTop > 0;
		// 1px of slack: a zoomed page can stop a fraction short of the true end.
		const end = node.scrollHeight - node.clientHeight - node.scrollTop > 1;
		if (last && last.start === start && last.end === end) return;
		last = { start, end };
		onChange(last);
	};

	// The scroller and each of its children: content that grows (a group unfolding) resizes a child.
	const sizes = new ResizeObserver(update);
	const observeChildren = () => {
		sizes.disconnect();
		sizes.observe(node);
		for (const child of node.children) sizes.observe(child);
	};
	const mutations = new MutationObserver(() => {
		observeChildren();
		update();
	});

	observeChildren();
	mutations.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
	node.addEventListener('scroll', update, { passive: true });
	update();

	return () => {
		node.removeEventListener('scroll', update);
		mutations.disconnect();
		sizes.disconnect();
	};
}

/**
 * scrollFade: the attachment that drives the theme's `scroll-fade-y` utility. It keeps
 * `data-scrollable` on the element that scrolls: "start", "end", "start end", or no attribute
 * when nothing lies beyond either edge. Where the browser has scroll-driven animations the
 * utility reads the element's scroll position itself and the attribute changes nothing you see;
 * everywhere else (Firefox today) the attribute is what fades the edges. It is set in every
 * browser, so a component may style on it too. Removing the attachment removes the attribute.
 *
 * Put both on the same element, the one with the overflow, and give it no background or shadow of
 * its own (the mask would fade those too):
 *
 * @example
 * <div class="scroll-fade-y max-h-80 overflow-y-auto p-1.5" {@attach scrollFade()}>…</div>
 */
export function scrollFade(): Attachment<HTMLElement> {
	return (node) => {
		const stop = scrollEdges(node, ({ start, end }) => {
			const value = [start && 'start', end && 'end'].filter(Boolean).join(' ');
			if (value) node.setAttribute('data-scrollable', value);
			else node.removeAttribute('data-scrollable');
		});
		return () => {
			stop();
			node.removeAttribute('data-scrollable');
		};
	};
}
