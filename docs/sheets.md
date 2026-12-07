# Sheets

A sheet is a spreadsheet with formulas, kept cell by cell. `src/lib/kinds/sheet/`.

- **Engine:** `@klementine/svelte-sheet` from npm. It brings the engine (cells as records, the
  formulas, files, and the editor: one sheet as one person works on it) and the grid, and no
  controls. Code without Svelte (the kind's file reader, its table, its sync rules, the
  agent's tools, a node test) imports the engine alone from `@klementine/svelte-sheet/core`;
  only the sheet's Svelte files import the root. The controls are this app's own files on the
  design system's parts (`toolbar.svelte`, `kind-tools.svelte`, `formula-bar.svelte`),
  working on the engine's `Editor`. The grid takes its ground, ink, lines, selection and the
  colours of a graph that rises or falls from the theme (`--ks-*`, set in `view.svelte`), so it follows the
  app's appearance; its words are this app's messages. Three things at the seam are this
  app's: the name a sheet file carries (`file.ts`), its error class (`errors.ts`: what the
  engine refuses as a `SheetError` leaves the kind as an `ArtifactError`; without it an agent
  would be told `internal`), and the reader's language (the editor is given the app's, not the
  browser's). The engine's codes are this app's as they are, except the three about a cell's
  kind, which say `cell_` here (`cell_kind_invalid`, `cell_kind_unknown`,
  `cell_value_invalid`), because in this app a kind is what an artifact is. `LIMITS.cellText`
  and the engine's `MAX_CELL_TEXT` are one number kept in two places; a test holds them
  together.
- **Model:** a cell is a record `cell:B3` with what was typed (`input`: text,
  a number, or a formula starting with `=`), how it is shown (`style`: bold, italic, align,
  number format, decimals) and, for a cell of a kind, the kind and its settings (`kind`,
  `props`); a column that is not the usual width is a record `col:B`. Only cells with
  something in them are records. Numbers are kept with a decimal point whatever the reader's
  language; the screen shows and takes them the reader's way. The engine's sheet is 100,000
  rows by 702 columns (A to ZZ); a tile holds 5,000 records (`LIMITS.liveRecords`), so a sheet
  here has at most 5,000 cells with something in them, and one write at most 2,000.
- **Kinds of cells:** a cell can be a checkbox, a dropdown or a small graph (the engine's
  kinds, drawn by its grid). The toolbar's „Kind of cell“ menu sets one on the selection
  (`kind-tools.svelte`). A new dropdown offers the values the selected cells hold, and its
  options are typed into the field beside the menu, separated by commas. A new graph draws the
  numbers to the left of its cell; its range is its entry, so the entry bar shows
  `=SPARKLINE(B2:B5)`, and that typed into a plain cell makes a graph. A graph with the
  engine's `trend` setting is drawn in the theme's green when it rises and its red when it
  falls; only a sheet file sets `trend` here, neither the menu nor the entry. A kind never
  changes what a cell holds: a formula, CSV, a card that reads a table and an agent get the
  value (a ticked box is TRUE). A value its kind does not take is kept and marked. Delete on
  cells with nothing typed in them takes their kinds off. The kinds have not been seen in
  this app yet: the library draws them in its own browser tests, and here the node tests
  cover the file, the sync and the codes.
- **Formulas:** the engine's (reference product: Google Sheets; the library's documentation
  lists the differences). Arithmetic, comparison, text join, 33 functions (SUM, AVERAGE, IF,
  IFERROR, ROUND, SUMIF, LEFT, …; `FUNCTIONS` lists them), `$A$1` references, errors as in a
  spreadsheet (`#DIV/0!`, `#VALUE!`, `#REF!`, `#NAME?`, `#CYCLE!`). A chain of a thousand cells
  works out without deep recursion; numbers are carried at full precision and read at 15
  digits. **The formula language is the same for every reader:** English function names, a
  decimal point, `,` or `;` between arguments. No dates.
- **Comments** on the selected cells or on the whole sheet ([comments.md](comments.md)), from
  the key at the end of the tools. A comment names its cells („B2:C5“); a press on it in the
  panel selects them again. Its cells carry a pin with the thread's number, the engine's own
  (`editor.pins`, carried as a patch until the library's next release): a press on it opens
  the thread. A comment keeps its cells' names and does not move with them.
- **Screen:** `view.svelte` with the tools (undo, redo, bold, italic, alignment, number
  format, decimals, kind of cell), the entry bar and the grid (the engine's `Grid`; only the
  rows and columns in view are drawn). Selection by pointer and arrows, typing, Enter and Tab, Delete, copy, cut and paste
  (within the sheet formulas move along; from elsewhere as tab-separated text), undo and redo,
  column widths by dragging. One entry field sits on the selected cell and holds the focus the
  whole time: text that arrives in it opens the cell, so typing works with input methods and
  dictation too, and a press on a tool leaves the keys with the grid. An entry still being
  typed is kept when the screen is left. The state of one sheet on a screen is the engine's
  `Editor`.
- **Tests:** `tests/sheet.test.ts` (what a person would notice, written from spreadsheet
  behaviour, and what this app adds at the engine's edges) and `tests/sheet-formula.test.ts`
  (the engine, rule by rule: the library has the same cases in its own tests; they stay here
  so that an update of the engine which changes a result shows in this app).
  `e2e/sheet.e2e.ts` is the sheet as a person works on it, in Chrome.
- **Where the engine follows Sheets rather than the simplest rule:** a single cell given to SUM,
  AVERAGE and the like counts as a one-cell range (text in it is skipped, not an error); COUNT
  and the tested range of SUMIF, COUNTIF and AVERAGEIF pass over errors; a cycle is the group of
  cells that actually read each other, so `=IF(FALSE, <itself>, 1)` is 1.
- **Agents:** `sheet_create` (a table, CSV or a sheet file), `sheet_read` (what is typed and
  what it shows, or CSV, or the file), `sheet_edit` (clear, write tables, format, column
  widths). The answer lists the cells that show an error. An agent cannot set a cell's kind:
  the engine's edits for agents (`applySheetOps`) have none yet. It reads a kind only in the
  sheet file, and a file with kinds makes a sheet with them. Its `clear` takes a cell's kind
  off with the rest; `write` keeps it.
- **File:** Export gives `<title>.sheet.json` (`format: tiles-sheet`, cells by address,
  styles, kinds, column widths; the engine's file under this app's name, `src/lib/kinds/sheet/file.ts`)
  or CSV with the values only. A file that carries the engine's own name (`svelte-sheet`) is
  not read as a sheet here. In CSV, text that
  another spreadsheet would run as a formula gets a leading apostrophe.
- **Others in the sheet:** where the others are shows in their hue (the engine's grid draws
  them from `editor.peers`, which `view.svelte` feeds from presence): their selected range
  washed and outlined, their cell ringed, their name on a flag at the cell's top right that
  fades a moment after they move (below the cell in the first row) and says „… is writing
  here“ while they type in it. This person's cell, range and open cell go out through presence
  (`cells`, and `at` as the open cell's record id). On the engine's grid the others' cells
  have not been seen in this app yet (the library draws them in its own browser test).
- **Known edges:** a person's undo puts a cell back as it was, also over a change an agent made
  to that cell since (last write wins). Opening a cell and closing it unchanged writes nothing.
  Touch screens are untested. Working out 5000 formula cells takes about 40 ms.
- **Not built:** inserting and deleting rows and columns (cells are addressed by place, and a
  shift under last-write-wins would let a colleague's late entry land on the wrong row; it
  needs stable row and column ids or one server-side shift), dates, sorting and filtering,
  fill-down, selecting whole rows or columns, formulas in the reader's language, kinds of
  cells for agents.
