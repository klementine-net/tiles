# Comments

A comment says what should be different, on the thing it is about. It is the same on every
kind of tile, and it is how a person and their agent talk about a tile: the person points and
writes, the agent reads, does it and answers, the person marks it as done. The shared parts are
in `src/lib/comments/`, the data in `convex/notes.ts` (in code a comment is a `note`).

## What a comment is on

Exactly one of three:

- **a passage** of a document's text (`anchor`: the block, the words and the words around
  them, found again as the text changes; [documents.md](documents.md));
- **a thing in a tile** (`on`): one of its records with what it was called when the comment
  was written, and a detail the kind owns. A slide (`Slide 4: Prices`), a board's shape (its
  words), a dashboard's card (its title), a sheet's cells (`B2:C5`, kept as the detail, with
  the top left cell as the record);
- **the whole tile** (neither).

A thing that is gone keeps its comment: the thread says that what it was about is no longer
there, with the name it had.

## Numbers and where a thread stands

- Every thread has a **number** in its tile, from 1, never used twice, so „do comment 3“ works
  in a terminal. Threads written before numbers existed get theirs, in the order they were
  written, with the tile's next comment; until then every read shows the numbers they will get.
- A thread is **open** (somebody has to do something), **answered** (an agent said the last
  word: the person's turn) or **resolved**. Only a person resolves and reopens. `answered` is
  not kept: it follows from who spoke last.
- Replies hang under the thread's first comment. A person edits and deletes their own words;
  an agent's answer is nobody's to edit, and goes with its thread.

## On the screen

- **The panel** beside the tile (`comments-panel.svelte`, the third view next to Info and
  History, opened by its key in the tile's footer; the key is a glyph, and how many are open
  is in its name, for whoever hears it, not on it): the answered
  threads first, then the open ones, by number; the resolved ones folded away. Above each
  thread what it is on; a press on that shows the thing where the tile's screen can (the slide
  comes to the stage, the shape into view, the cells are selected). While a thread waits for
  the agent, the sentence to say to the agent stands above the threads with its Copy key:
  nothing can be pushed to an agent.
- **A new comment** is written in the field at the panel's foot. In front of it stands what it
  will be on: the thing picked in the tile, or „The whole tile“. The × on a picked thing lets
  it go for this comment.
- **Asking for one from the tile:** a deck's and a board's tools have a comment key (on the
  slide being worked on, on the picked shape; with none picked, on the board), a sheet's tools
  one for the selected cells, a dashboard card's menu „Comment“. A document's key is in its
  row of tools, on the selected words, and its threads also stand in the margin beside their
  passages.
- **A pin** with the thread's number marks the thing (`comment-pin.svelte`): on a slide, in the
  strip and on the stage; at a shape's corner on a board, at the same size at every zoom; on a
  card. Several on one thing are one pin that says how many. A press opens the panel on that
  thread. The pin is ink while the thread waits for the agent, and the comments' own wash once
  the agent has answered. Resolved threads have no pin. A sheet's cells have none yet.
- A kind's screen tells the comments what it points at (`room.point`, `room.svelte.ts`): what
  is picked, how to show a thing, whether a thing is still there. Pages and the panel never ask
  which kind a tile is.

## Agents

- `comments_read` `{ artifactId }`: the tile's threads, open and answered first, each with its
  number, where it stands, what it is on (`whole`, a `record` with the id the kind's own read
  tool gives, or a `passage` with its block and words), its words and its replies; and how many
  are open.
- `comment_answer` `{ artifactId, n, text }`: a reply to thread `n`, written under the agent's
  name. Refused on a resolved thread (`note_resolved`).
- `document_notes` is unchanged: a document's threads on passages, in reading order.

An agent cannot start a thread or resolve one.

## What does not travel

Comments are kept apart from a tile's records: they are not in its file, not in a shared copy,
not in its versions and not in search.

## What was checked

`convex/notes.test.ts` (numbers, the three places, who may do what, the agent's two calls) and
`e2e/comments.e2e.ts` in Chrome against the local app: a deck from the first comment to the
agent's answer and resolving, pins, a slide that goes; a sheet's cells, a board, a dashboard's
card; the panel through axe in light and dark. Not tried: two people commenting at the same
moment, and a phone.

## Not built

A pin on a sheet's cells, and a sheet's comment that moves with its cells (it keeps their
names, so rows put in above it leave it on what stands there now); an agent starting a thread; a notice when an answer arrives while the
tile is closed (the tile's row in a list says how many are open).
