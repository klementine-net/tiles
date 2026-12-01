# Tabs without a screen

The rules of a row of tabs, in plain TypeScript: no DOM, no framework, nothing drawn. Whoever
uses it keeps the state and builds the row; Tiles' own row is one such screen
(`src/routes/desktop/_lib/tab-strip.svelte`). Nothing in this folder imports from outside it
(`tests/headless.test.ts` holds that), so it can leave for a package of its own.

## What is here

- **`list.ts`: the row as data.** `{ tabs, active }`, where a tab is anything with an `id`.
  `activated`, `stepped` (the next or previous tab, going round), `moved` (a tab to another
  place) and `shifted` (one place towards an end: what a key does).
- **`reorder.ts`: dragging a tab to another place, as numbers.** The caller measures its tabs
  (`Box`: where each starts and how long it is) and feeds the pointer in; out come how far the
  dragged tab is from its place, which of the others stand aside (`aside`), and the place it
  takes when let go, ready for `moved`. `nudge` says how far to scroll a row whose end the
  pointer holds a tab at.

```ts
let drag = pressed(id, pointer, boxes); // pointer down on a tab
drag = dragged(drag, pointer); // every pointer move
if (drag.moving) draw(drag.offset, aside(drag));
if (drag.moving) list = moved(list, drag.id, drag.index); // pointer up
```

## What is not here yet

Still in Tiles' own code, and what a package would take next: opening and closing a tab (they
know what a new tab shows), what comes back after a restart, which tab a key brings to the
front, a row with more tabs than fit, and one page per tab that keeps its state behind the
others.
