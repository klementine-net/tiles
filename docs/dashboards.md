# Dashboards

A dashboard is cards in an order: a number, a line chart, a bar chart, a table (all four read
data) or a piece of text. One record per card (`card`: kind, title, width of one to three
columns, a fractional `order`, and where its data comes from or its `text`), so two people
arranging different cards never write over each other. `src/lib/kinds/dashboard/`.

- **A card reads data; it keeps no numbers of its own.** Its `data` is one of two sources
  (`model.ts`): a `sheet` of the same workspace, whole or one `range`, followed live; or a
  `query` run on a database through one of the workspace's connections
  (`{ connection, sql }`, below). Rows sent to a card (by an agent, a file or an old screen) are
  refused with `card_rows_not_allowed`, whose detail names the two ways. To show numbers that
  are in nobody's database, put them in a sheet: the card dialog starts one beside the
  dashboard, named after the card. One rule reads every table (`data.ts`): the first row names
  the columns, the first column names the rows, and every other column that holds only numbers
  is a series. A number card shows the latest value of the first series, the change from the
  row before, and the line that led there; a table of one column has no names for its rows, so
  its value carries none.
- **A long table** is read as its first row and its last ones (`cutRows`, `src/lib/kinds/tables.ts`):
  at most 500 rows, 30 columns and 500 characters a value. The card says so under its source
  („Last 499 of 2,133 rows. Set a range to read others.“), and an agent's read carries
  `rowsLeftOut`. A value longer than 500 characters is cut and ends in „…“.
- **A sheet's rows summed up.** A sheet card may sum its range up instead of showing every row
  (`aggregate` on the source, `src/lib/kinds/aggregate.ts`): one or more of count, sum,
  average, lowest and highest, each of a column named in the range's first row; grouped by up
  to three columns and per span of time (hour, day, week, month, quarter, year); sorted by what
  it gives and cut to a number of rows. It works over the whole range and only then is the
  table cut to size, so a sum over 3,000 rows is the sum of all of them. Spans of time are read
  from dates written as a file writes them (2026-01-15, with a time if it has one) or as
  day.month.year (15.01.2026), in UTC; text like 1/2/2026 says nothing certain about the day,
  so rows without a readable date are left out, and the spans come in time order. One group
  column with a span of time and one value comes out a row per span and a column per group, as
  a chart of several lines reads it. A column the card names that the first row no longer has
  says so on the card (`aggregate_column_missing`); a spec that is no spec is refused as sent
  (`aggregate_invalid`). The dialog offers one value, one group, a span, the order (as they
  come, or the largest first) and a number of rows; an agent can send more, and the dialog
  keeps it as it is until one of its fields is changed. Under the card one line says what the
  numbers are („Sum of Amount, by Region, per month“). The summing is plain TypeScript with no
  import from outside its folder, tested on its own (`tests/aggregate.test.ts`). Filters are not
  built.
- **Reading a sheet** is the first projection between kinds: `tables.ts` names the kinds a
  table can be read out of and their readers (`sheet/table.ts`: what the cells show, formulas
  worked out). A screen follows the sheet with the queries every screen uses (`live.get`,
  `live.records`), so access is the viewer's own: a card whose sheet is gone, in the trash or
  not theirs to see says so on the card, and the others carry on
  (`src/lib/live/use-table.svelte.ts`). A whole sheet is sent again on each of its changes,
  which is fine for sheets of a few hundred cells and not measured beyond.

## Connections and queries

- **A connection** is a workspace's way to a database: the address of the database's MCP
  server (the same kind of connector agents use) and a token, sent as
  `Authorization: Bearer <token>`. A person adds one in Settings, Connections (`convex/connections.ts`):
  Tiles reaches the server, lists its tools and keeps the connection only if one of them takes
  SQL. Database servers name that tool and its argument differently (`query` with `sql`,
  `read_query` with `query`, `run_sql`, `execute_sql`); Tiles picks the likeliest
  (`queryTools`, `src/lib/queries/run.ts`), and when the server listed more than one, the
  connection's row offers the others. A tool that takes SQL and answers with something about it
  (its plan) is not offered, nor one that needs another argument besides the SQL (a project's
  id): the second is not built. The address is HTTPS, or HTTP for a server on the
  same machine; a name or password in it is refused (the token field is for that), and the
  workspace sees it without its query string. Changing a connection's address or token means
  removing it and adding it again; Remove asks first, since the token is kept nowhere else.
- **The token stays on the server.** It is kept in the data layer and read only by its own
  internal functions, for the action that runs a query. No function a browser or an agent
  calls returns it (`convex/queries.test.ts` checks the person's and the agent's list). Who may
  see a workspace's connections and name one on a card (`connectionUser`) and who may add,
  change or remove one (`connectionManager`) are decided in `convex/lib/access.ts`, apart, so
  a narrower rule for the second never takes a connection out of a card's reach; for now both
  are every member of the workspace, as with agent tokens. Agents list connections and run
  queries; they cannot add one. So every member of the workspace, and every agent with one of
  its tokens, can read whatever a connection's token can read, by putting a query on a card or
  trying one through `dashboard_run`: give a connection a token that reads only what the whole
  workspace may see. Settings says so where the token is given.
- **A query** is one statement that reads (`src/lib/queries/sql.ts`): it begins as a reading
  statement does (SELECT, WITH, VALUES, TABLE, SHOW, DESCRIBE, EXPLAIN) and has no word that
  writes outside its quotes and comments (INSERT, UPDATE, DELETE, MERGE, INTO, CREATE, DROP,
  ALTER, …). Anything else is refused before it is kept (`query_not_read_only`, `query_invalid`
  for more than one statement or none). This is a check on the words, as far as Tiles can ask
  for it, not a guarantee: a function can write, and SQL has many dialects. What guarantees it
  is a credential that can only read.
- **Where it runs.** A query runs in an action of the data layer (`convex/queries.ts`), with
  the connection's token, in every way Tiles runs (the one server, development, a Worker with
  Convex's cloud). A run is asked for by the card's screen (when it shows a query it has no
  answer to, and when the answer is older than 15 minutes, again every 15 minutes while it is
  shown), by a person (the card's „Run again“ and „Try again“), by an agent, or by an agent's
  edit that sets a query; however many ask, one run at a time. Nobody looking means nothing
  runs, so a database is not asked for dashboards nobody opens. The SQL that runs is always the
  card's as it is kept, never one a screen hands in. The answer is kept apart from the card
  (`queryResults`), one per card, so a run never changes the dashboard, its revision or its
  history; when a card's query changes, its old answer goes with it. The card says where its
  numbers come from and when they were asked for („From Sales database, ran 5 minutes ago“).
  With Convex's cloud the server runs elsewhere and reaches only addresses on the internet.
- **An answer** is read as a table (`src/lib/queries/answer.ts`): from what the tool gave as
  data, else from JSON in its text (also wrapped in words of the server's own): a list of
  objects, a list of lists (the first names the columns), or an object holding one of those
  (`rows`, `data`, `results`, …, with `columns` or `fields`). A server may also give a part per
  row: one part is one row, none is a query that found nothing. Text that is a plain number is a
  number (databases send large and exact numbers as text), unless it starts with a zero or has
  more whole digits than a number holds exactly; a long id in JSON text stays as it is written.
  A column of nothing but midnights is a column of days („2026-01-15“), since that is how a date
  arrives. Two columns of one name are one where the server sends rows as objects: name them
  apart (`as`). The protocol client (`src/lib/queries/mcp.ts`) is
  the official MCP client library (`@modelcontextprotocol/client`) over Streamable HTTP, with
  the 2025 handshake: JSON or a stream of events, and a session id handed out is sent back.
  What is Tiles' own: the token as a bearer header, a limit on the time a request may take and
  on an answer's length, no redirect, and the codes below. A run asks the server for its query
  and nothing else; the library's stream of the server's own messages is not opened.
- **Every failure has its code**, said on the card with what to do and a retry, never as a
  banner; the key that fixes it leads (Edit for the query, Settings for the connection, Try
  again when the server was away). A connection: `connection_unreachable` (nothing answered,
  or a server error), `connection_token_refused` (401, 403), `connection_not_mcp` (something
  answered, not as an MCP server, or one that names a protocol version the library does not
  speak), `connection_no_query_tool` (when it is added),
  `connection_not_found` (removed, or not this workspace's: removing one says so on its cards
  at once). A query: `query_not_read_only`, `query_invalid`, `query_tool_missing` (the server no
  longer has the tool), `query_failed` (the database refused it; its own words are shown, cut to
  500 characters), `query_timeout` (30 seconds), `query_result_too_large` (an answer over
  2,000,000 bytes), `query_result_unreadable` (the answer holds no table, or its data does
  not match the output schema its tool lists). Words for each in English and German
  (`messages/`).
- **Tested** with node tests against a made-up database MCP server on this machine
  (`tests/fake-mcp.ts`, `tests/queries.test.ts`: every refusal, JSON and streamed answers, the
  session, the token, a redirect that is not followed, a run that times out leaving no request
  open), the data layer's rules with `convex-test` (`convex/queries.test.ts`),
  and a browser test that adds a connection to that made-up server in Settings and runs a
  card's query through it (`e2e/kinds.e2e.ts`).
- **Tested against a real database** (`pnpm test:database`, `tests/database/`): Postgres 17
  behind Google's [MCP Toolbox for Databases](https://github.com/googleapis/mcp-toolbox) 1.18,
  signed in as a role that can only read. Which of its 29 tools is taken, what each kind of
  column comes back as, a query that finds nothing, one that is too slow or answers too much, the
  database's own words for a mistake, and a function that writes, which passes the check on the
  words and is stopped by the role. It needs Docker, and installs the Toolbox (a 340 MB program)
  beside the test the first time, so it is a command of its own; CI runs it on every push. No
  other database and no other server has been run against.
- **With the Toolbox:** start it beside Tiles with a role that can only read, and add
  `http://127.0.0.1:5000/mcp` in Settings, Connections. It asks for no token by itself, so the
  field stays empty, and it should answer on this machine only, as it does unless told otherwise.

  ```sh
  POSTGRES_HOST=127.0.0.1 POSTGRES_DATABASE=shop POSTGRES_USER=reader POSTGRES_PASSWORD=… \
    npx @toolbox-sdk/server@1.18.0 --prebuilt postgres
  ```

## The rest

- **Charts** (`src/lib/charts/`): own SVG on the theme's chart palette (`--chart-1` to `-4`,
  never cycled: more than four series fold into „Other“), 2px lines, bars of at most 24px that
  grow from zero, hairline grid, a legend from two series on, a tooltip under the pointer, and
  the numbers as a table from the card's menu (the keyboard's and a screen reader's way to
  them). `scale.ts` holds the arithmetic and is tested on its own.
- **People:** an agent puts the cards on. An empty dashboard says so and has one key that
  copies the prompt for the agent. The prompt names the tile by its id, so the agent fills this
  one and makes no other; it is not on the screen unless the browser refuses the clipboard,
  when it stands there to be copied by hand (`src/lib/components/ask-agent.svelte`). A person changes what is there: a card's Edit
  opens the dialog: what it shows, its title, and where its numbers come from: a sheet (or a
  new one, started beside the dashboard) and a range, every row or summed up, or a connection
  and its SQL (the fields are shared with a slide's figure, which also takes rows typed into
  it: `src/lib/kinds/table-source-fields.svelte`). A card's menu: Edit, Comment ([comments.md](comments.md); a card's open threads show as a pin
  beside its menu's key), Run again (a query), Show as table, its width, Move earlier and later,
  Remove (with Undo). A card can also be dragged by its head to another place (the pointer's
  shortcut for the two „Move“ items).
- **Agents:** `dashboard_create`, `dashboard_read` (a card that follows a sheet comes with the
  rows it shows right now, or the reason it cannot be read; a card that runs a query with its
  latest answer, when it ran, and `running` or `notRunYet`), `dashboard_edit` (`remove`,
  `update`, `add` with `after`, `order`; `baseRev` as everywhere; a card's query that is new or
  changed runs at once), `dashboard_connections` (the workspace's connections) and
  `dashboard_run` (a card's query now, or a query to try on a connection, which keeps nothing:
  the way an agent learns a database's tables before it writes a card's SQL). A person's own
  prompt to their own agent writes the SQL; Tiles has no model of its own.
- **File:** `<title>.dashboard.json` (`format: "tiles-dashboard"`, version 2). Every card is
  in it with the numbers it showed when the file was written and where they came from
  (`from`: a sheet, its range and how it is summed up, or a connection and its SQL). Opened
  again, a card reads from there: in the same workspace it carries on as it was; elsewhere its
  sheet or connection is not there and the card says so. A card with rows and no `from` is
  refused with `card_rows_not_allowed`. A copy and a template keep pointing at the same sheet
  and connection; a restored version points where it pointed then.
- **Search** finds a dashboard by its cards' titles and its text. A query's SQL is not
  searched.
- **Limits:** 100 cards; a table of 500 rows, 30 columns and 500 characters a value, read cut
  to them; a query of 10,000 characters; 20 connections a workspace.
- **Order:** cards and slides keep fractional order keys (`src/lib/kinds/keys.ts`). Two people
  adding at one place at once get the same key and sort by id; the next move or add between
  them spreads that run out again (`makeRoom`), so placing never fails. Tested, also with
  keys nobody could have made here. Known limit: the records that make room are written whole
  from the screen that moves, so a change someone else made to one of them in that same
  moment can be written over (last write wins, as for every record).
