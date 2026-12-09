# Sheets

A sheet is a spreadsheet with formulas, kept cell by cell. `src/lib/kinds/sheet/`.

- **Engine:** `@klementine/svelte-sheet` from npm. It brings the engine (cells as records, the
  formulas, files, and the editor: one sheet as one person works on it) and the grid, and no
  controls. Code without Svelte (the kind's file reader, its table, its sync rules, the
  agent's tools, a node test) imports the engine alone from `@klementine/svelte-sheet/core`;
  only the sheet's Svelte files import the root. The controls are this app's own files on the
  design system's parts (`toolbar.svelte`, `kind-tools.svelte`, `formula-bar.svelte`),
  working on the engine's `Editor`. The grid takes its ground, ink, lines, selection and the
  colours of a graph that rises or falls from the theme (`--ks-*`, set in `grid.svelte`), so it
  follows the app's appearance; with the system's forced colours on (a contrast theme) the
  engine draws in the system's colours and these values do not apply. Its words are this app's
  messages. Three things at the seam are this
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
  `props`); a column that is not the usual width is a record `col:B`. A row is who it is,
  wherever it stands: one that was put in, moved or taken out has a record of its own
  (`row:~kfjqhzmt` with where it stands, `row:7` when it is gone), a cell in a row that was put
  in is named by it (`cell:B~kfjqhzmt`), and no cell below is named anew. So a place does not
  say which record is there: the sheet is asked (`cellId`, `where`). The records' version is 2.
  The data layer keeps the three types the engine writes (`cell`, `col`, `row`,
  `src/lib/kinds/records.ts`); a type it does not know is refused, and the change it came with
  is not kept.
  A sheet an earlier version of this app made (version 1) is a sheet of version 2 as it is: no
  record is rewritten, its tile keeps the number it was made with (`schema` 1; a version is
  only ever held against its own tile), and there is nothing to bring up to date. The other
  way round does not hold: once a row was put in, an earlier version of this app reads that
  sheet wrongly, and it refuses a file of version 2. Only cells with
  something in them are records. Numbers are kept with a decimal point whatever the reader's
  language; the screen shows and takes them the reader's way. The engine's sheet is 100,000
  rows by 702 columns (A to ZZ); a tile holds 5,000 records (`LIMITS.liveRecords`), so a sheet
  here has at most 5,000 cells with something in them, and one write at most 2,000.
- **Kinds of cells:** a cell can be a checkbox, a dropdown or a small graph (the engine's
  kinds, drawn by its grid). The toolbar's „Kind of cell“ menu sets one on the selection
  (`kind-tools.svelte`). A new dropdown offers the values the selected cells hold, and its
  options are typed into the field beside the menu, separated by commas. A new graph draws the
  numbers to the left of its cell; its range is its entry, so the entry bar shows
  `=SPARKLINE(B2:B5)`, and that typed into a plain cell makes a graph. A graph that has no
  range yet (no numbers stood to its left) has an empty entry, and a range typed there is its
  range, with the function around it or without. A graph with the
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
  (`editor.pins`): a press on it opens the thread. A comment keeps its cells as the id of their
  range (`comments.ts`, the engine's `rangeId`), so it stays on them when rows or columns are
  put in, taken out or moved, and the panel calls it by where they stand now; once nothing of
  them is left it has no pin and keeps the name it was written under. On a sheet where no row
  was ever moved the id reads as the name („B2:C5“), which is what a comment of an earlier
  version kept: it is read as the id it is. An agent is told where the cells stand now
  (`comments_read`). A comment on whole rows or columns is on their cells as far as the sheet
  is used.
- **Screen:** `view.svelte` with the tools (undo, redo, bold, italic, alignment, number
  format, decimals, kind of cell), the entry bar and the grid (the engine's `Grid`; only the
  rows and columns in view are drawn). Selection by pointer and arrows, typing, Enter and Tab, Delete, copy, cut and paste
  (within the sheet formulas move along; from elsewhere as tab-separated text), undo and redo,
  column widths by dragging. Plain words longer than their cell run on over the empty cells to
  its right and end at the next cell that shows something; a cell of a kind stays in its cell.
  A press on a row's number or a column's letter selects the whole
  row or column (Shift Space and Ctrl Space do it from the keys); with whole rows or columns
  selected, Ctrl Alt = (⌘ ⌥ = on a Mac) puts as many in before them and Ctrl Alt − takes them
  out, each one undo step, and every formula keeps pointing at its cells. The engine reads the
  character the key gives, and takes + for = (on a keyboard where = needs Shift, Ctrl Alt + is
  the same key). The tools have a menu for the same (`rows-tools.svelte`, „Rows and columns“):
  a row above or below the selection, a column left or right of it, as many as the selection
  has, and its rows or its columns taken out. The menu needs no whole row or column: one cell
  stands for its row and its column. With whole rows selected it offers the rows' steps only,
  with whole columns the columns'. When there is no
  room (the sheet's last rows hold something) the key or the menu does nothing and a toast says
  why (`sheet_full`). A right-click selects what it landed on; the menu is still the browser's.
  One entry field sits on the selected cell and holds the focus the
  whole time: text that arrives in it opens the cell, so typing works with input methods and
  dictation too, and a press on a tool leaves the keys with the grid. An entry still being
  typed is kept when the screen is left. The state of one sheet on a screen is the engine's
  `Editor`.
- **Tests:** `tests/sheet.test.ts` (what a person would notice, written from spreadsheet
  behaviour, and what this app adds at the engine's edges) and `tests/sheet-formula.test.ts`
  (the engine, rule by rule: the library has the same cases in its own tests; they stay here
  so that an update of the engine which changes a result shows in this app).
  `tests/sheet-rows.test.ts` puts a row in above a value and reads the sheet in every place
  that reads one (a card's table, the agent's read, the file, CSV, a shared copy, the search),
  reads records, a file and a comment as an earlier version wrote them, holds a sheet that
  is only read against the row keys, and holds the record types the data layer keeps against
  what an editor writes.
  `e2e/sheet.e2e.ts` is the sheet as a person works on it, in Chrome; `e2e/comments.e2e.ts`
  puts a row in above two comments with the keys, asks the agents' door where their cells
  stand (which is the proof that the row was kept), takes one comment's row out and brings it
  back with Undo.
- **Where the engine follows Sheets rather than the simplest rule:** a single cell given to SUM,
  AVERAGE and the like counts as a one-cell range (text in it is skipped, not an error); COUNT
  and the tested range of SUMIF, COUNTIF and AVERAGEIF pass over errors; a cycle is the group of
  cells that actually read each other, so `=IF(FALSE, <itself>, 1)` is 1.
- **Agents:** `sheet_create` (a table, CSV or a sheet file), `sheet_read` (what is typed and
  what it shows, or CSV, or the file), `sheet_edit` (clear, write tables, format, column
  widths). The answer lists the cells that show an error. Every address an agent passes names
  the sheet as it stands when it is read, rows a person put in included. An agent cannot put
  rows or columns in or take them out: the engine's edits for agents would (`insert`,
  `delete`), and `sheet_edit` does not pass them on yet. An agent cannot set a cell's kind:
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
- **Not built:** a right-click menu on the cells (rows and columns are in the tools' menu and
  on the keys), moving a row or a column from the screen, rows and columns from an agent, a card's or a
  chart's range that follows its cells (it names places: a row put in above it moves the table
  under it), dates, sorting and filtering, fill-down, formulas in the reader's language, kinds
  of cells for agents. Not tried: two people putting rows in at the same moment (the
  library's own tests have it), the row keys on a Mac, and the row keys on Windows with a
  keyboard on which Ctrl Alt gives a third character (AltGr; on a German one „~“ for +): the
  engine may not know the key there. A contrast theme was not looked at in this app either.
