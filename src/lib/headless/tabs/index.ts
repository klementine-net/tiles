/*
 * Tabs without a screen: the rules of a row of tabs and of dragging one to another place,
 * in plain TypeScript. It draws nothing and knows no framework; whoever uses it keeps the
 * state and builds the row. README.md says what is here and what is not yet.
 */
export { activated, moved, shifted, stepped, type TabList } from './list.ts';
export { aside, dragged, nudge, pressed, SLOP, type Box, type Drag } from './reorder.ts';
