# Dashboards

A dashboard is cards in an order: a number, a line chart, a bar chart, a table (all four read a
table) or a piece of text. One record per card (`card`: kind, title, width of one to three
columns, a fractional `order`, and its `data` or `text`), so two people arranging different
cards never write over each other. `src/lib/kinds/dashboard/`.

- **A table has one source** (`src/lib/kinds/tables.ts`): `rows` the card keeps itself, or a
  `sheet` of the same workspace, whole or one `range`, followed live. One rule reads it for
  every card (`data.ts`): the first row names the columns, the first column names the rows, and
  every other column that holds only numbers is a series. A number card shows the latest value
  of the first series, the change from the row before, and the line that led there.
- **A long sheet** is read as its first row and its last ones (`cutRows`): the first names the
  columns, the newest is what a number or a line is about. The card says so under its source
  („Last 499 of 2,133 rows. Set a range to read others.“), and an agent's read carries
  `rowsLeftOut`. A value longer than 500 characters is cut and ends in „…“.
- **Reading a sheet** is the first projection between kinds: `tables.ts` names the kinds a
  table can be read out of and their readers (`sheet/table.ts`: what the cells show, formulas
  worked out). A screen follows the sheet with the queries every screen uses (`live.get`,
  `live.records`), so access is the viewer's own: a card whose sheet is gone, in the trash or
  not theirs to see says so on the card, and the others carry on
  (`src/lib/live/use-table.svelte.ts`). A whole sheet is sent again on each of its changes,
  which is fine for sheets of a few hundred cells and not measured beyond.
- **Charts** (`src/lib/charts/`): own SVG on the theme's chart palette (`--chart-1` to `-4`,
  never cycled: more than four series fold into „Other“), 2px lines, bars of at most 24px that
  grow from zero, hairline grid, a legend from two series on, a tooltip under the pointer, and
  the numbers as a table from the card's menu (the keyboard's and a screen reader's way to
  them). `scale.ts` holds the arithmetic and is tested on its own.
- **People:** „Add card“ in the bar (and in the empty state) opens the dialog: what it shows,
  its title, and its numbers from a sheet or typed or pasted right there (one row per line;
  commas, semicolons or a spreadsheet's tabs; decimal commas with the latter two; the fields
  are shared with a slide's figure: `src/lib/kinds/table-source-fields.svelte`). Typed rows
  come back to be changed exactly as they are kept (`src/lib/kinds/typed.ts`): rows nobody
  touched are saved as they were, and what is written reads back the same (text that looks
  like a number, a separator or a line break in a value stand in quotes; digits with a zero
  in front, numbers too long to hold and codes like „1E5“ stay text; only a whole value can
  be quoted, so a quote nobody closed never swallows the rows after it). A seeded test reads
  4,000 tables of awkward values back. A card's
  menu: Edit, Show as table, its width, Move earlier and later, Remove (with Undo). A card can
  also be dragged by its head to another place (the pointer's shortcut for the two „Move“ items).
- **Agents:** `dashboard_create`, `dashboard_read` (a card that follows a sheet comes with the
  rows it shows right now, or the reason it cannot be read), `dashboard_edit` (`remove`,
  `update`, `add` with `after`, `order`; `baseRev` as everywhere).
- **File:** `<title>.dashboard.json` (`format: "tiles-dashboard"`). It stands on its own:
  a card that read a sheet is written with the numbers it showed and where they came from
  (`from`), and a dashboard opened from a file keeps those numbers itself; it no longer
  follows the sheet, which may not exist where the file is opened. A copy and a template keep
  pointing at the same sheet; a restored version points where it pointed then.
- **Search** finds a dashboard by its cards' titles, its text and the words in rows it keeps.
- **Limits:** 100 cards; a table of 500 rows, 30 columns, 500 characters a value and 150,000
  characters in all (it is kept in one record). Past them rows of its own are refused with
  `table_too_large`, said under the field; a sheet is read cut to them (above).
- **Order:** cards and slides keep fractional order keys (`src/lib/kinds/keys.ts`). Two people
  adding at one place at once get the same key and sort by id; the next move or add between
  them spreads that run out again (`makeRoom`), so placing never fails. Tested, also with
  keys nobody could have made here. Known limit: the records that make room are written whole
  from the screen that moves, so a change someone else made to one of them in that same
  moment can be written over (last write wins, as for every record).
