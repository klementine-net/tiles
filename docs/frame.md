# The frame

What surrounds every kind: where artifacts are, and how a person starts and files one.

## Workspaces and people

- **Workspaces own everything.** A first sign-in creates the person and a workspace they own
  (someone in an organisation gets its workspace instead: Teams, below). Artifacts and agent
  tokens belong to the workspace; any member sees and manages them.
- **People make artifacts too**, not only agents: `artifacts.create`. Every artifact says who made
  it (`createdBy`: an agent's token or a person).
- **Agents:** `/mcp` (stateless Streamable HTTP), with the tools the [README](../README.md)
  lists; `/api/push` is the plain-HTTP twin of `document_write`. A push makes a new document or
  replaces one.
- **Teams:** a workspace is a Kinde organisation (see [sign-in.md](sign-in.md)): built
  and tested on this side, never run against Kinde.

## Home, All tiles and folders

- **Pages:** Home (`/`), All tiles (`/tiles`), a folder (`/p/[id]`), a tile (`/a/[id]`) and
  the Trash (`/trash`); Settings opens over them (agent tokens, with the lines to copy for
  Claude Code and Codex). English and German.
- **Home** (`/`): the band (start a tile of any kind; then the workspace's templates), the way
  to an agent (below), and the ten tiles changed last, ending in the way to all of them. The
  band's kinds stand in rows of three (up to four in one row on a desk); on a phone each glyph
  stands above its name, and what does not fill a row of three stands two to a row. Under
  860px the rail is hidden; Home then carries the keys that open Search and Settings, at its
  top.
- **All tiles** (`/tiles`): every tile by when it last changed, 50 at a time („Show more“,
  `artifacts.listPage`), all of them or one kind at a time. The kind stands in the address
  (`?kind=sheet`), so Back and a reload keep it, and it is read from an index of its own, so a
  page is never short of what it should hold. Where there is no rail (a narrow screen), the
  folders stand above the list. (`artifacts.list` keeps its newest 100 for ⌘K and for
  choosing the sheet a table reads, and an agent's `tiles_list` reads the newest 50,
  `agent.list`.)
- **„Connect your agent“** stands on Home, under the band, until an agent of the person's own has
  made or changed a tile (`connectStep`, `src/routes/_lib/connect.ts`). Choosing Claude Code,
  Codex or another agent makes a token of that name and shows what to copy: the command (or the
  address and the header), then a first thing to ask for. The command can be shown as long as
  the window is open; after that the section says the agent has made nothing yet and offers a
  new one. Reading tiles leaves no trace, so an agent that only reads still counts as waiting.
  More agents, and revoking one, are in Settings, Agents, which shows the same texts.
- **Folders** keep tiles together; every member of the workspace sees them. A tile is filed in
  one folder or in none. Removing a folder asks first and keeps what was in it. In the data and
  in addresses a folder is a `project` (`convex/projects.ts`, `projectId`, `/p/[id]`,
  `project_not_found`): the word on the screen changed, the names in code did not.
  **A folder's page** has Home's band, filing what it starts there, and its own list.
- **The row lists read stays calm:** a live artifact's moving part (`rev`, `recordCount`,
  `changedBy`) is its own row in `heads`, and a live write moves `artifacts.updatedAt` at most
  once a minute. Otherwise every keystroke in a sheet would re-run every open list.
- **Not built:** Agents cannot name a folder or a template yet (the functions take
  `projectId`; the tools do not pass it). Folders do not nest. Lists are by when a tile changed;
  there is no other order.

## A tile's menu, status and templates

- **One menu per tile** (`src/lib/components/tile-menu/`), the same wherever the tile is named:
  a right-click on its row in the rail, on a list's row, on its tab (the desktop window) and on
  its name in its footer, and the ⋯ key of a row. Its rows: Rename, Move to, Pin to sidebar,
  Pin tab (the desktop window only), Copy link, Copy prompt, Duplicate, Save as template,
  Export, then Move to trash. A template has Rename and Move to trash. One list (`tile-actions.svelte.ts`) makes
  the ⋯ menu, the right-click menu and, on the tile's own page, ⌘K's rows. A double click on a
  tile's name (its row in the rail, its tab, its name in the footer) renames it.
- **Export** in the menu has the kind's ways (a sheet: its file or CSV; a deck: Markdown or
  print; a page: its file or its HTML). A kind's file is made by its view, which offers its
  ways while it is open (`offerExport`, `src/lib/tile-export.svelte.ts`); Export from a row
  opens the tile and exports there (`src/lib/arrival.ts`, a note in the tab's session that
  lives 20 seconds).
- **Move to trash** from any of these leaves the tile's page, wherever the menu was: the menu
  says which tile went (`src/lib/trashed.ts`, a broadcast to every page of the app in this
  browser, so it reaches a tab's page from the desktop window's rail and tab strip), and the
  tile's page, hearing its own id, goes to the last step of its trail (its folder, else Home).
  A tile that someone else trashed stays on its page, which then says it is not there. An
  end-to-end test trashes the open tile from its row in the rail (`e2e/frame.e2e.ts`) and, in
  the desktop window, from its tab, from the window's rail and by a drop on the Trash
  (`e2e/desktop.e2e.ts`).
- **„Move to“** and Export: their sub-menus are drawn in the page's own layer
  (`tile-menu-content.svelte`). Drawn inside the menu, whose surface clips (for its fading
  edges), they would be cut off entirely. An end-to-end test files a tile by keyboard (the ⋯
  key of its row in the rail) and by pointer (a right-click on its name). The shared menu part
  (klementine.ui) still clips sub-menus for any other caller.
- **Status:** an artifact is `active` (in the lists), a `template` (in the band, never filed) or
  in the `trash` (in no list but the Trash's; trashing deletes nothing, Undo restores it). A
  template is a copy kept as a starting point; "new from template" is another copy
  (`artifacts.copy`; a live copy takes its records across in steps when there are many).

## The rail

- **The rail** (`src/routes/_lib/components/rail.svelte`): Search (opens ⌘K), Home, Settings, then
  the person's **pinned** tiles and the workspace's **tiles**, scrolling by themselves, and the
  **Trash** above the account. Under „Tiles“ stand the way to All tiles, then the folders („+“
  names a new one), then the tiles filed in no folder, the eight changed last, with „Show all“
  when there are more. A folder's name is the way to its page; the key before it opens the
  folder in place to the twelve tiles changed last in it (`rail-tile-list.svelte`). A tile's
  row (`rail-tile.svelte`) has the tile menu: its ⋯ key always shows on the open tile and on
  the others while pointed at or focused; a right-click on the row opens the same menu, and a
  double click renames. The key lies over the row's end: a name has the row's whole width, and
  only while the key shows does it make room for it and is cut off there. A name too long for the rail is whole in a hint, only then
  (`full-name-hint.svelte`; a tab's name too). Which
  folders stand open is kept per device, like the rail's width. Its edge sets its width
  (drag, or the arrow keys on the focused edge; double-click resets); ⌘\ or its key hides it, and
  a key at the screen's top left brings it back. Both are kept per device
  (`src/routes/_lib/rail.svelte.ts`).
- **Drag a tile** from a list or from the rail onto a folder in the rail to file it, onto the Trash to trash it,
  each with Undo (`src/lib/tile-drag.ts`, `rail-drop.svelte`); the tile menu stays the way that
  needs no pointer.

## ⌘K and search

- **⌘K** (`quick-find.svelte`): empty, the tiles changed last, starting a tile of each kind
  or a folder, and the places (Home, All tiles, the Trash, Settings); typed into, tiles by their title and by the words inside
  them (with the words around the match), folders by name, the actions whose words match, and
  starting a tile with what was typed as its title. On a folder's page a new tile is filed
  there. First in the list, under its name, stands what can be done with the thing the screen
  shows (see [look.md](look.md)). Enter does the first row: it is chosen again whenever the
  list changes, and while the search has not answered only the open screen's own rows count,
  so Enter never starts a new tile because the tile looked for was not listed yet. The dialog
  stays mounted and fades out, so what it renders must hold while it is closed: its queries
  are off then (no data, and not loading either). An error thrown there stops the dialog's
  exit and leaves its veil over the page, taking every click; `pnpm e2e` fails on any error
  the page throws.
- **Search** (`convex/search.ts`): a search index on titles, and `searchTexts`, one row per tile
  with its words (each kind's text projection, `src/lib/kinds/text.ts`; formulas left out),
  gathered again a minute after a tile starts changing (`lib/live.ts` schedules it). Tiles made
  before search get theirs with `npx convex run search:backfill` (safe to run again).

## Pins

- **Pins** (`convex/pins.ts`): each person their own, at most 30, in the order pinned; a tile in
  the trash leaves the rail and comes back when restored. Templates are not pinned.

## The Trash

- **The Trash** (`/trash`): what was trashed, newest first, with when it goes; Restore, and
  Delete for good (asks first; `ConfirmDialog`). Empty trash asks too. A cron deletes what has
  been there 30 days (`convex/crons.ts`, `convex/purge.ts`): the tile's row at once, then
  everything hanging off it step by step.

## Version history

- **History** (`convex/history.ts`, the footer's „Version history“ key; kept for good). Tiles
  are changed in place, so versions are kept as they go: one at the end of each editing session
  (5 minutes without a change, or every hour of changes without a pause;
  `convex/lib/history.ts`), its records copied in parts (`snapshots`, `snapshotParts`, well
  under a row's size). A version goes only with its tile, when that is deleted for good, so
  what a tile held before any change can come back; each version is a whole copy of the tile,
  and the data folder grows with them. The panel reads them newest first, 50 at a time, with
  „Show more“ under the list (`history.listPage`), as Home reads the tiles. Restore keeps
  what is there now as a version first, then writes the version back through the normal
  live writes (removals first), so open screens follow it as they follow
  anyone's change; the toast's Undo restores that version again. One restore at a time per
  tile (`restore_running`); a version from an older format of its kind is refused
  (`version_outdated`). No preview yet: a version shows when and by whom, and Restore is undone
  as easily as it is done. Tiles made before history get their first version with
  `npx convex run history:backfill` (safe to run again); `history:keep` keeps one now (support,
  the end-to-end tests).

## Info beside a tile

- **Info beside a tile** (the footer's ⓘ key): its kind, project, who made it and when, who
  changed it last, a document's notes (`artifacts.info`). The panel
  (`src/lib/side-panel.svelte.ts`) shows Comments, History or Info, one at a time, each opened
  and closed by its key in the footer (`panel-keys.svelte`); which one is kept per device on
  wide windows.

## Import and Copy link

- **Import** („Import“ beside „New“ on Home and in a project, „Import a file“ in ⌘K;
  `src/routes/_lib/import-tile.ts`): one file becomes a new tile of the kind that opens it.
  Markdown (`.md`, `.markdown`, `.txt`) becomes a document, named by its top heading if it
  opens with one, else by the file's name; CSV and TSV become a sheet, written from A1 as if
  typed (the separator is the file's own: a comma, a semicolon or a tab; a semicolon file's
  decimal commas are read as numbers; UTF-8, UTF-16 and Windows-1252 are read); a sheet or
  board file from Export comes back as the same sheet or board. Each kind names the files
  it opens in the kinds' files registry (`src/lib/kinds/files.ts`, its reader in
  `<kind>/open.ts`); the agent door builds its records with the same functions. Everything
  that can be wrong with a file is found before anything is made
  (`src/lib/kinds/open-file.ts`), and said in one of four ways: not a kind of file Tiles
  opens, empty, too big for one tile (5 MB, 5,000 records, a sheet's 100,000 rows and 702
  columns, one paragraph or cell past its limit), or unreadable (damaged, or from a newer
  version). `artifacts.create` takes the first write's worth of records, so most files are one
  change; the rest of a larger one follows, and a half-written tile is deleted again if a step
  fails. One file at a time; no .docx, .xlsx or Notion export.
- **Copy link** (the tile menu): the tile's address on the clipboard. It opens for the people
  of the tile's workspace and nobody else. For anyone else there is **Share** (off for now),
  which makes a link to a copy ([sharing.md](sharing.md)).
- **Copy prompt** (the tile menu, so on every tile of every kind and in ⌘K): what to say to an
  agent about the tile, on the clipboard. Nothing can be pushed to an agent, so the person
  pastes it there and adds what is to be done. It is one line, the kind's own (`prompt` in its
  registry entry, `src/lib/kinds/index.ts`): „Work on the sheet “Budget” in Tiles (id …). It
  is already there: don't make a new one.“ The id is for the agent and is never on the screen.
  An empty dashboard, page, kanban and deck have the same key on the screen
  (`src/lib/components/prompt-key.svelte`), which copies a line for the start: fill it, build
  it, keep your plan on it, draft it.

## The example tile

- **The example tile**: a workspace that was just made gets one document, „Welcome to Tiles“,
  in the language the person reads Tiles in (`src/routes/_lib/welcome.ts`; its words name
  keys and menu items through the same messages the screen uses). `account.ensure` reports
  the workspaces a call made (`started`) to that call only, so the example is made once; if
  making it fails, the workspace starts empty. Workspaces from before get none. Not covered
  by `pnpm e2e` (it needs a person who never signed in); tried in headless Chrome with a fresh
  `DEV_USER_ID`.

## Settings

- **Settings is a dialog**, not a page: a sidebar of sections (Account: General, Keyboard
  shortcuts; the workspace, a team's by its name: Members, Agents, Connections, the databases
  a dashboard reads: [dashboards.md](dashboards.md)) and the open section beside
  it. General holds the person's name (kept on Enter or when the field is left; chosen once,
  it stays over the name the sign-in or the computer gives: `account.rename`, `nameChosen`),
  the appearance (System, Light, Dark; the rail's key flips the same setting), the language,
  Sign out and the version (`__APP_VERSION__` and `__APP_COMMIT__`,
  set by vite.config.ts). An installed desktop app also says there when a newer version is
  out, and has a last row that turns the looking off; the rail's Settings key then carries a
  small dot ([desktop.md](desktop.md), New versions). Before that row stands „Report a
  problem“ (Reporting a problem, below). The rail's Settings key, `g s`, Home's gear key on a phone and Home's
  empty state open it (`src/routes/_lib/settings.ts`); the open section is
  `page.state.settings` (shallow routing), so Back closes it. A new language reloads the page
  and opens General again. On a phone it fills the screen, the sections in a row above.

## Reporting a problem

A problem is reported as an issue on GitHub, in a form (`.github/ISSUE_TEMPLATE/bug.yml`).
The app sends nothing: it puts a report together, shows it whole, and the person copies it
into the form. This is in the versions after 0.0.4; the form itself is there for every
version.

- **Where.** Settings, General, „Report a problem“, and the same key on the page that says
  something failed, where the report also carries that page's reference. Under the key the
  report appears with its Copy key, and under it the form's address with its own. The address
  is copied, not opened: the desktop window opens no address but the app's own, and a page of
  the app has no way to have the system open one.
- **What a report holds** (`src/lib/report.ts`; always in English): the version and commit,
  how the app runs, what the window says it is (the browser's name for itself), the kind of
  screen (a route's pattern, never an address with an id), and the failures this window logged
  itself. From a server the desktop app started it also holds the system (`linux x64 …`, the
  Node's version) and the last lines of that server's log: the lines about its start and the
  failures nobody expected, at most 40 entries, the newest last.
- **What it leaves out.** Of the log only those two kinds of line are taken, so nothing the
  database or another program wrote comes along. An entry that could name a secret or a token
  is left out whole. Paths lose the account's name (`/Users/~/…`). Of a failure the first
  line of its message and eight lines of its stack are kept. A failure's message can still
  quote what it failed on, which is why the report is shown before it is copied and why the
  words above it say that issues are public.
- **Who is handed log lines.** Only the window of a server the desktop app started
  (`server/report.ts`, `/api/report`): that copy runs on the person's own machine, for the
  person alone. A host and a checkout answer `off`, so a failure's message never reaches a
  browser there; their report says so and carries what the window knows.
- **A start that fails** has no server to ask. For a stop the person cannot settle (the
  database or this version did not start, the computer is not supported, or the reason is not
  known) the desktop app's start page has two keys: „Report on GitHub“ opens the form in the
  person's browser, and „Show the file“ picks the log out in the system's file manager
  (`server.log` in the data folder), to be read and added by hand. That file is not filtered.
  The address and the file are the shell's own; the page hands in nothing (docs/desktop.md).
  Where the shell says that nothing opened, and in a plain browser, the page names the
  address and the log's place instead. The form's second field shows what is pasted as plain
  text and takes no file, so the log's words are pasted there, or the file is dropped into
  the first field; the form says so.
- **Checked:** `tests/report.test.ts` puts a made-up log through the filter (a database's
  line, another program's JSON, account names on three systems, a secret, a token), holds
  that only a server started with the desktop app's mark hands lines out, and that the app,
  the start page and the README name the same form. `e2e/frame.e2e.ts` presses the key in
  Settings on the development server (which answers `off`), then with a desktop app's answer
  handed in, and reads both copies from the clipboard. The built app, started as one server
  the way the desktop app starts it (its mark naming a stand-in program, its output in
  `server.log`), answered with its system and its start lines; an agent looked at the row in
  that server's Settings at a wide window and a phone's width. `e2e/start-page.e2e.ts` opens
  the start page as a file in headless Chrome, with a stand-in for the shell: each key calls
  its command and hands nothing in, a refusal shows the address or the path, a stop with
  something to do has no keys, and a plain browser gets the address and the log's place; an
  agent looked at pictures of it in both languages and at a narrow window. The shell with the
  two commands was built on Linux, Windows and macOS (Apple silicon) by a build started by
  hand, and each package it made started there; a start that works never shows the two keys.
  GitHub's page of the form's file, read by a script without signing in, shows the form with
  its two fields and names no fault in it.
  **Not checked:** the two keys were pressed in no window of the app, on any system: that the
  browser and the file manager then open was not tried, and neither was a browser started
  from an AppImage, which inherits the settings its start script makes for GTK. The key on the
  page that says something failed was not rendered (no test reaches that page), no installed
  app has shown the key in Settings, and the form at its own address, which asks for a
  sign-in, has been seen and filled in by no one.

## Errors

- **Errors** carry a stable `code` everywhere (`src/lib/errors.ts`); the pages map codes to words.
  A failure nobody expected shows a short reference on the error page and writes it with the
  details to the log (the server's, which on Cloudflare is the Worker's; the console in the
  browser), so a person can quote it (`src/lib/error-id.ts`, `handleError` in both hooks).
- **The connection**: lost for more than a moment, a toast says so until it is back
  (`connection-note.svelte`).

## For a keyboard

- **For a keyboard**: „Skip to content“ is the first Tab stop on every screen and puts the
  focus into the screen (`<main>`), past the rail.

## At the extremes and known limits

- **At the extremes** (audit of 2026-11-18): with 10,108 tiles in one workspace Home shows its
  first rows in about a second, „Show more“ and ⌘K's search answer in about 0.2 s, and
  emptying a trash of 300 takes 6 s. Titles of 200 characters without a space, long German
  compounds, markup, right-to-left text and emoji stay inside their rows, the bar, the rail,
  the menus and the toasts. The footer's keys are glyphs, so on a phone the tile's name keeps
  the room.
- **Known limits**, none of them said on the screen: a workspace shows its first 200
  projects, 50 templates, 200 members and 200 agent tokens. Search finds a tile by the start
  of a word of its title („Newslet“), but in the audit not by the start of a 63-character
  word; where that limit lies was not measured. Not checked: a screen reader (axe is a
  machine's reading of the page, not a person listening).

## Access

- **Access lives in one module**, `convex/lib/access.ts`: every function that takes the id of an
  artifact or a project goes through it. Someone else's, a missing one and a malformed id answer
  the same. `convex/frame.test.ts` proves the walls with two people in two workspaces
  (convex-test; the browser has one dev identity).

## End-to-end tests

- **End-to-end tests** (`e2e/`, Playwright on the system's Chrome): ⌘K, pins, Info, the rail,
  dragging onto a project and the Trash, the Trash, Settings, a cut connection, restoring a
  document's, a sheet's and a deck's version with their editors open, Import, Copy link and
  „Move to“ (`frame.e2e.ts`); and every screen of the frame through axe in light and dark, plus
  the way past the rail by keyboard (`a11y.e2e.ts`). The desktop app's start page is opened as
  a file, with a stand-in for the shell (`start-page.e2e.ts`). `pnpm e2e` with the app and
  Convex running locally; not in CI yet (it needs a backend there).
