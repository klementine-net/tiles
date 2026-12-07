# Kanbans

A kanban is columns side by side with cards in them; a card moves from column to column as the
work goes on. It is for a plan in progress, and first of all an agent's: the agent lays out
what it is working on, a column for each stage and a card for each step, and moves the cards
as it goes, so the people see where the work stands and can add to it, reorder it and comment.
An empty kanban and the description of `kanban_create` both say so. `src/lib/kinds/kanban/`. The kind is `kanban` in code, in addresses and in the
tools' names; a `board` is the whiteboard ([boards.md](boards.md)).

- **Engine:** `@klementine/svelte-board` from npm. It brings the engine (columns and cards as
  records in a store, an editor with a method for every change, undo, and the rules of carrying
  a card with a pointer or with the keys) and the board (`Kanban`: the columns, a folded column
  as a pill with its count, the cards, the drag, the keys, and what is said to a screen
  reader), and no controls. Code without Svelte (the kind's sync rules, its file, the agent's
  tools, its words for search, a node test) imports the engine alone from
  `@klementine/svelte-board/core`; only the kind's Svelte files import the root. The controls
  are this app's own files on the design system's parts (`tool-bar.svelte`,
  `column-foot.svelte`, the app's name dialog), working on the engine's `Editor`. The board
  takes its grounds, ink, lines, focus ring, shadow, radii, font and motion from the theme
  (`--kb-*`, set in `board.svelte`) and is told the app's appearance (`scheme`); its words are
  this app's messages, in English and German. Three things at the seam are this app's: the
  name a kanban file carries (`file.ts`), its error class (`errors.ts`: what the engine refuses
  as a `BoardError` leaves the kind as an `ArtifactError`; without it an agent would be told
  `internal`), and the rule that a card's column exists (`standing`, below). Each of the
  engine's codes has this app's name here, which says the thing and then what is wrong with
  it, as the other kinds' codes do:

  | The engine's code | This app's code            | When                                         |
  | ----------------- | -------------------------- | -------------------------------------------- |
  | `unknown_column`  | `kanban_column_not_found`  | no column has this id                        |
  | `unknown_card`    | `kanban_card_not_found`    | no card has this id, or none in that column  |
  | `duplicate_id`    | `kanban_id_used`           | a column or a card with this id is there     |
  | `bad_text`        | `kanban_text_invalid`      | a name or a title is empty or too long       |
  | `bad_props`       | `kanban_card_kind_invalid` | a card's kind or its settings are not valid  |
  | `bad_file`        | `file_invalid`             | the file is no kanban file (as for any kind) |

  The map lists every code of the engine, so a new one in the library stops the build
  until it is decided there. `LIMITS.kanbanColumnName` and `LIMITS.kanbanCardTitle` are the
  engine's `MAX_NAME` and `MAX_TITLE`, kept in two places; a test holds them together.

- **Model:** a column is a record `column:<id>` with its `name` (1 to 120 characters), its
  place among the columns (`index`, a fractional key) and whether it is `folded`. A card is a
  record `card:<id>` with its `title` (1 to 500 characters), the `column` it is in, its place
  there (`index`) and, for a card of a kind, the kind and its settings (`kind`, `props`). The
  one kind the engine brings is a task: a card with a tick (`props.done`). There are no groups
  inside a column. The records' version is the engine's `BOARD_VERSION`. A tile holds 5,000
  records (`LIMITS.liveRecords`): a kanban's columns and cards together.
- **A card's column exists.** The live sync reads records one by one, and a card can arrive
  before its column, so `sync-rules.ts` asks of one record only that it is a column or a card
  the engine takes (`checkRecord`, which holds the text limits) under its own id. That its
  column exists is asked of a whole board (`standing`): whoever reads a kanban as a whole (an
  agent's read and edit, the file, a copy) reads it through that.
- **Screen:** `view.svelte`: the tools, flat at the top, then the board (the engine's
  `Kanban`). A card is dragged with a mouse or, after a still press, with a finger; with the
  keys, Space or Enter picks the card up, the arrows choose its place, Space or Enter puts it
  down and Escape puts it back, and each step is said in a polite live region in this app's
  words. A move that is refused is said there too, where it happened (this app refuses none: it
  sets no rule of its own for a move). Ctrl/⌘+Z on a card undoes, and undo takes back only this
  person's own changes. A column folds into a pill from the key in its head and opens again
  with a press on the pill; the fold is part of the kanban, so everyone sees it.
- **The controls** are this app's. In the tools (`tool-bar.svelte`): undo and redo, „Add
  column“ (its name is asked for in a dialog), the „Card“ menu and the comment key. Under each
  column's cards (`column-foot.svelte`, the engine's `footer`): „Add a card“, which turns into
  the field for the card's title (Enter adds it and keeps the field for the next, Escape
  leaves, and leaving the field any other way keeps what was typed as a card), and the column's
  menu (Rename, Move left, Move right, Remove; a column goes with its cards, and Undo brings
  them back). The engine gives an app room under a column's cards and nowhere else, so a
  column's keys stand at its foot and a card has no key of its own: the „Card“ menu in the
  tools is about the card that has the keys (the one last pressed or reached with the arrows),
  says its title at its top, and holds Rename, „Turn into a task“ or „Turn into a plain card“,
  „Mark as done“ or „Mark as not done“, and Remove. While no card has the keys it says so.
- **States:** loading is columns' places under the tools' row (the frame's `skeleton`); a tile
  or its cards that could not be read say so with a Reload (the frame's); a kanban without a
  column says what a kanban is for and has the key that copies the prompt for an agent
  (`src/lib/components/ask-agent.svelte`, in the engine's `empty`), while „Add column“ stands
  in the tools above it; else the board.
- **Comments** on a card or on the whole kanban ([comments.md](comments.md)), from the key at
  the end of the tools: on the card that has the keys, else on the kanban. A comment calls its
  card by its title; a press on it in the panel gives that card the keys and brings it into
  view (its column's pill, where the column is folded). A card has no pin.
- **Others on the kanban:** where the others are shows in their hue (the engine draws them
  from `editor.peers`, which `view.svelte` feeds from presence): the card that has their keys
  is ringed, with their name on a flag in its corner that fades a moment after they move. This
  person's card goes out through presence (`at`, the card's record id). Someone on a card in a
  folded column is not drawn.
- **Agents:** `kanban_create` (columns, each with its cards, or a kanban file), `kanban_read`
  (the columns first to last with their cards top to bottom, each with its id and the `rev` it
  last changed at, or the file), `kanban_edit` (`remove`, `addColumns`, `addCards`, `update`,
  in that order as one change: add, rename, move and remove a column or a card, fold a column,
  make a card a task and set it done). An edit is worked out on the engine's editor without a
  screen (`ops.ts`), so every record an agent leaves is one the engine made, and a refused edit
  writes nothing. An agent may give a new column or card an id of its own (`column:review`).
  With `baseRev`, an edit over something a person changed since the agent read is refused
  (`changed_since_read`); the cards of a column it removes count. A column or a card that is
  not there answers `kanban_column_not_found` or `kanban_card_not_found`.
- **File:** Export gives `<title>.kanban.json`: the engine's file (`version`, `records`) with
  this app's name for it and the title in front (`format: tiles-kanban`), its columns first to
  last, then each column's cards top to bottom. Import takes it back as a new kanban. The
  engine's bare file carries no name, and a file without one is not read as a kanban here (a
  .json file is asked of every kind that keeps one; what is inside says whose it is).
- **Search** reads a column's name and a card's title (`text.ts`).
- **Tests:** `tests/kanban.test.ts`: what the sync lets in, two people on one kanban through
  the live sync (a column and its cards arriving in one answer, a move, a tick, a fold, undo
  only of one's own, a broken record left out, a card left without its column), the agent's
  edits and each refusal with its code, the file out and back, and the engine's refusals as
  this app's errors. `tests/import.test.ts` has the kanban's file among the .json files, and
  `share/tests/` its copy. `convex/kinds.test.ts` runs the kind through the data layer with
  every other. `e2e/kinds.e2e.ts` has a kanban from an empty board to a card moved with the
  keys, ticked, undone and kept over a reload; `e2e/comments.e2e.ts` has a kanban an agent made
  over the agents' door: a card dragged with the mouse into another column, a comment on it as
  the agent reads it, the agent's edit on the open screen, and two refusals by their codes;
  `e2e/actions.e2e.ts` compares its screen with ⌘K's rows.
- **What was checked:** the node tests, the type check, the linter, and those end-to-end
  tests, which drive the local app in Chrome. In the same automated Chrome, run once and not
  kept as tests: a column renamed and moved from its menu, a card renamed from the „Card“ menu,
  the file out and in again as a new tile, and the screen in light and dark, looked at in
  screenshots. No person has used it yet. Checked by none of this: the others' cards on the
  screen (two people at once), a version brought back from the history, Duplicate and „Save as
  template“, a kanban found by a card's words, a phone's width beyond one screenshot, the
  copy's screen, a touch screen, a screen reader, Firefox and Safari. The engine's board is
  drawn and driven in the library's own browser tests, which run in Chrome; the library calls
  itself early development, little tested in parts.
- **Known edges:** two people can leave a card without a column (one removes a column in the
  moment the other puts a card into it; last write wins per record). Such a card is on no
  screen, in no file and in no agent's read, and stays in the tile's records until the tile
  goes. A person's undo puts a column or a card back as it was, also over a change someone
  else made to it since. While the keys are elsewhere (in the tools, in a dialog) nothing on
  the board marks the card that has them; the „Card“ menu names it instead. On a narrow
  screen the board scrolls sideways.
- **Not built:** a key, a menu or a comment pin on a card, a right-click menu and a double
  click to rename (the engine's card has no place for an app's control); a column's keys in
  its head; dragging a column (it moves from its menu, one place at a time); a mark on the
  card that has the keys while the focus is elsewhere; a layout of its own for a phone; a
  card's text beyond its title, dates, people and labels on a card, a limit on a column; kinds
  of cards other than a task (an agent reads another kind's name and leaves it as it is); a
  table for a dashboard's card or a slide to read (cards as rows); pictures. Sharing by link
  is off in this app ([sharing.md](sharing.md)); a kanban's copy and its read-only screen
  exist (`shared.ts`, `shared.svelte`: the board without controls, no card picked up, no tick
  set), are held by the copies' node test, and are not in the sharing service's end-to-end
  test.
