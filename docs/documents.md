# Documents

How a document is saved, how the paper edits it live in the browser, the comments in its
margin, what agents do with it, and what was checked. The code is in `src/lib/kinds/document/`.

## Saved paragraph by paragraph

A document is saved paragraph by paragraph, in the same shared store as sheets and boards,
rather than as one merging document. Two people (or a person and an agent) change different
paragraphs without touching each other's; two typing in the same paragraph at the same moment
can lose words (the later write wins).

- **Records** (`src/lib/kinds/document/records.ts`): one per block (paragraph, heading, quote,
  list item, code, rule, table row, picture): `{ id, type: 'block', order, block }`. `order` is a
  fractional key (`fractional-indexing`, as `@klementine/svelte-draw` uses), ties broken by id. A
  block keeps its id for life; new blocks get random ids.
- **Markdown both ways**: `markdown.ts` reads it, `serialize.ts` writes it. Round trip is the
  rule (`tests/document.test.ts`): parsing what is written gives the same blocks, except that a
  space at the inner edge of a mark moves outside it (Markdown cannot keep it there).
- **Keeping ids** (`diff.ts`): when a whole document is replaced (an agent's push), unchanged
  blocks are not written, a reworded block keeps its id and place, and only
  what is left over is new or removed.
- **Not written:** the `versions` table is still in the schema (`convex/schema.ts`), but nothing
  adds rows to it, and `artifacts.latestVersion` is set to 1 when a tile is made and stays there.

## The paper is the editor

- **In the browser:** the paper is the editor, with no mode to enter: the design system's editor
  (klementine.ui's `editor` part, TipTap 3, composed in `block-editor.svelte` with the `/` menu;
  its tools stand flat above the paper, in `format-bar.svelte`) reads the records live (the
  shared frame shows the save state). Opening a document neither takes the focus nor scrolls; a
  click puts the caret there.
  What the person types is saved as they type, one record per changed block (`live-editor.ts`:
  every paragraph, heading, code block and divider carries its block's id as `blockId`; a new
  one gets a fresh id, a copy gets a fresh id). What someone else changes comes into the editor
  in place: each changed block only where it differs, then whatever came or went, so the caret
  stays where it was (checked with an agent changing the paragraphs above and below it). A
  change that arrives while a character is being composed waits for the composition to end.
- **The editor and the blocks** (`prose.ts`): flat blocks become the editor's nested content
  (lists in list items, quotes, to-dos as task items, table rows as paragraphs marked
  `tableRow`) and back; the round trip is tested with ids. What the blocks cannot hold is
  flattened on the way back (a second paragraph in a list item becomes another list item).
- **Typing** is sent in bursts of 300 ms (`sync-rules.ts`): fewer writes, and still on the other
  screens within about a third of a second.
- **A paragraph someone is typing in is theirs** (the lease, `takenBlocks` in `live-editor.ts`):
  while another person's presence says they are writing in a block, the editor gives it their
  hue's wash, their caret's tab says „Bo is writing here“, and nothing this person does changes it:
  typing, formatting (bold, a link), its list or its to-do tick (the editor refuses any change
  after which the block or what it sits in is not as it was; other paragraphs stay free, and a
  new paragraph next to it goes in). It frees itself five seconds after they stop typing or
  when they leave. A block the person is writing in themselves stays theirs, so two who start
  in the same instant both go on (and the later write wins, as before). Agents take no lease:
  an agent's edit still goes in.
- **Others' carets** (`peerCarets`): a thin line in their hue where their caret is (a block and
  a place in its text), their name on a tab in their hue's wash that shows when it moves and
  fades after about four seconds (it stays while they write). Values from outside the editor (the lease, carets,
  passages) are fed in by one helper (`fed`): nothing is dispatched when nothing changed, and
  nothing while a character is being composed.

## Comments in the margin

A document's comments are the ones every kind has ([comments.md](comments.md): numbers, an
agent's answers, the panel beside the tile), and a document has a place of its own for them
besides: the paper stands in the middle, its threads on passages in the margin beside it at the height of their
passages (the selected one pinned there, the others yielding:
`src/lib/kinds/document/rail-layout.ts`, measured from the marks' boxes), paper and margin in
one scroll area. Select words and the tools above the paper offer „Add comment“ (or ⌘⌥M); the
thread starts in the margin. A comment on the whole document is written in the panel and
stands only there. Threads have replies, Resolve / Reopen, and Edit / Delete on your own
notes (deleting a thread with replies asks first). Below the width the margin needs, the threads
follow the paper as a list. Convex: `notes.list`, `notes.add` (a thread or, with `parentId`, a
reply), `notes.update`, `notes.remove`, `notes.setState`; the agent's `document_notes` nests
replies in their threads, and `comments_read` and `comment_answer` are the tools for comments
on every kind.

- **Comments on a passage** keep their block's id and the words they mark. The screen finds the passage again
  in the block as it is now (`anchors.ts`: the words, then the most matching context); a note
  whose words are gone is **detached** and says so with its quote, and re-attaches when the words
  come back. A note that carries a `versionId` (`convex/schema.ts`) is kept and is not shown.
- **In the editor:** the editor marks the threads' passages (`notePassages`,
  `mark[data-notes]`, the butter wash), the margin stands beside it, a press on a passage selects
  its thread, and replying and resolving work there. A new comment starts from words selected in
  the editor: „Add comment“ among the tools above the paper (a ToolbarButton at the end of
  `format-bar.svelte`'s row) or ⌘⌥M (Ctrl+Alt+M). Positions in a
  block's text and in the editor are mapped by `text-offsets.ts` (a line break counts one,
  tested).

## Agents

`document_read` returns the Markdown and the blocks with their ids and `rev`;
`document_edit` replaces, inserts or removes single blocks by id (`block_not_found` for an
unknown one); `document_write` publishes, or replaces a whole document keeping ids. Both writes
take `baseRev` and refuse with `changed_since_read` only when a block they would write changed
since. `document_notes` puts the threads on passages in reading order and marks detached ones.

## Download

Download gives `<title>.md`: the title as a heading, then the blocks as Markdown
(`serialize.ts`).

## What was checked

- **Checked on 2026-11-15** in headless Chromium against the local backend, with a second
  person driven from the command line: the lease (marked, typing refused there, the next
  paragraph free; bold, a list change and freeing), carets both ways, pointers both ways, notes
  in the editor (marks, selecting, starting a note).
- **Not checked:** two signed-in people in two browsers waits on Kinde. Paste and to-do toggles
  are not tried in the browser. (`e2e/kinds.e2e.ts` starts two comments from „Add comment“ among
  the tools above the paper; `e2e/format.e2e.ts` covers the block type, bold on and off, a
  link and a list there.)

## Not built yet

On purpose: an agent's suggestions in the margin („Replace X with Y“ with accept and reject),
version diffs, guest reviewers, billing.
