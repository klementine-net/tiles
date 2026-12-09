# Agents: Tiles

Tiles: the documents, sheets, boards, slides, dashboards, pages and kanbans a team and its
agents make together. A SvelteKit 3 app on Convex. Read README.md, then the page under `docs/` for the part
you work on, then this.

- **This repository is public** (`klementine-net/tiles`), MIT licensed. Everything committed
  here is published: no local paths, nothing private and no person's name in code, docs or
  commit messages (the copyright holder's stands in the licence and the package fields, and
  nowhere else). A deploy, a release and a push of a tag are the maintainer's own steps: never
  without his word.
- **The docs read as a published project** (README.md and `docs/`): what is, in the present
  tense, with what is not built and what was checked said plainly; an early-development
  warning where people arrive; openly built with AI. Never write that something was seen in a
  browser when a test rendered it, or that a person tried what an agent tried. Another tool
  is named for a plain fact about it (what Excel writes into a CSV file) or credited once in
  the README's Credits; it is never the measure of a part. Change the page under `docs/` with
  the code it describes.
- **Data lives in `convex/`.** Before touching it, read `convex/_generated/ai/guidelines.md`.
  Every function checks who is calling in `convex/lib/auth.ts` and what they may reach in
  `convex/lib/access.ts` (never a membership check of its own), and throws `{ code, detail }`
  (`convex/lib/errors.ts`). A workspace of a Kinde organisation is open only to a token that
  names it (`covers`); never admit by a member row alone, and never take an organisation from
  a request. The `code` is the contract: never rename one once shipped, and the UI never
  branches on the prose. Server routes answer non-2xx as `{ code, detail }` too. A failure
  nobody expected gets a reference (`src/lib/error-id.ts`, `handleError` in the hooks); its
  message never reaches the browser.
- **A paginated query never refuses what the caller cannot reach (any more),** such as a tile
  deleted or a project removed while its list is open: it answers `EMPTY_PAGE`
  (`ifReachable`, `convex/lib/access.ts`). Convex's client throws on a failed page before it
  passes the update on, so a refusal leaves the whole screen on what it showed before.
- **The board's engine** is `@klementine/svelte-draw` from npm. Code without Svelte (a kind's
  model, the server, Convex, a node test) imports `@klementine/svelte-draw/core`, never the
  root: the root is the Svelte layer. The engine brings no controls and no words: the board's
  tool row, style panel, zoom and right-click menu are its own files in
  `src/lib/kinds/board/`, named by this app's messages (`labels.ts`).
- **The sheet's engine** is `@klementine/svelte-sheet` from npm. Code without Svelte (the
  kind's file reader, table, sync rules, the agent's tools, a node test) imports
  `@klementine/svelte-sheet/core`, never the root. The engine brings the grid and its kinds of
  cells (checkbox, dropdown, small graph) and no other controls: the toolbar, the menu that
  sets a cell's kind, the menu for rows and columns and the entry bar are this app's files in
  `src/lib/kinds/sheet/`. The
  engine refuses with its own error class: every way into the kind (a tool, a file being
  opened, a table read) runs its work through `asArtifactErrors` (`errors.ts`), or an agent is
  told `internal`; its map names this app's code for each of the engine's, so a new code in
  the library stops the build until it is decided there. A sheet file is read and written through this app's `file.ts`, which gives
  it this app's name. What a sheet lacks is built in the library, with its tests, and carried
  here as a patch until it is released (`patches/`, named in `pnpm-workspace.yaml`); never
  beside it. Nothing is carried now. A place on a sheet does not say which record is there
  (rows and columns are put in and taken out): ask the sheet or the editor (`cellId`, `where`),
  and keep cells for later by their range's id, never by name (`comments.ts`, as a comment
  does). Whoever reads a sheet hands the engine every record, rows included.
- **The kanban's engine** is `@klementine/svelte-board` from npm (`docs/kanban.md`). The kind
  is `kanban` everywhere; a `board` is the whiteboard. Code without Svelte (the kind's sync
  rules, file, the agent's tools, a node test) imports `@klementine/svelte-board/core`, never
  the root. The engine brings the board (columns, cards, the drag, the keys) and no controls:
  the tools, a column's keys under its cards and the dialogs are this app's files in
  `src/lib/kinds/kanban/`, and what the library lacks is built in the library and used from a
  release, never beside it or as a patch here. Every way into the kind runs its work through
  `asArtifactErrors` (`errors.ts`), whose map lists every code of the engine. Whoever reads a
  kanban as a whole (a tool, the file, a copy) reads it through `standing`
  (`sync-rules.ts`): a card's column exists, and the sync cannot ask that of one record.
- **Look:** the klementine.ui design system (flat, dark first, generous rounding): its theme
  (`src/lib/klementine/theme.css`) and its components in `src/lib/registry/ui/`, installed by
  the shadcn-svelte CLI from the design system's registry. Never hand-roll a row, button, chip,
  card or input when a registry part exists, and never edit a registry file here: it is fixed
  in the design system and installed again. No hex colours: tokens only. Fonts come from the
  app's own address (`@fontsource` in `src/app.css`), never from a font CDN.
- **Orange is Klementine's alone.** Tiles is a Klementine product: orange appears only as
  her, never as a colour of the app's own controls. She is on Home, before the greeting
  (`src/lib/components/klementine-face.svelte`: her circle, two ink eyes, a small smile;
  never whites, highlights, blush, texture or a leaf), and in the app's icon, where the top
  right of its four tiles is hers. She is always called Klementine. The icon's two drawings are
  `src-tauri/icons/icon.svg` (48 px and up) and `icon-small.svg` (16 to 32 px);
  `node scripts/icons.mjs` makes every other icon file from them (the PNGs a Linux package
  installs, `icon.ico` for Windows, `icon.icns` for macOS, the favicon), so change a drawing
  and run it, never a made file. In `tauri.conf.json` the first PNG listed is the window's own
  icon on Linux.
- **One colour per person.** A person's face is their avatar tint (`avatarTint`). Where
  several work at once (carets, pointers, cells, their face in the bar, their comments) each
  person has a hue of the theme's person palette, given when they arrive and kept for the
  visit (`presenceHues`, `convex/lib/hues.ts`), never other colours. Members in Settings show
  the hue their id asks for (`ownHue`).
- **The rail** is 216px wide by default (its edge sets 184 to 360px, ⌘\ hides it; both kept
  per device): the wordmark, the workspace, Search (⌘K), Home and Settings, then the person's
  pinned tiles and the workspace's tiles scrolling by themselves (the way to All tiles, the
  folders, each opening in place, then the tiles filed in none), the Trash, and the account
  initial with the appearance key at the foot. A tile's row has the tile menu: its ⋯ key
  always shows on the open tile, on the others while pointed at or focused, and it lies over
  the row's end (the name has the row's whole width and makes room only while the key shows,
  never a place kept for a hidden key); a right-click
  opens the same menu, a double click renames, and a name cut off is whole in a hint (only
  then; a tab's name too). A folder is a `project` in the data and in
  addresses; only the word on the screen is „folder“. Columns scroll themselves. A tile's
  page can show the side panel (Comments, Info or History) beside it
  (`src/lib/side-panel.svelte.ts`).
  Generic shell pieces live in `src/lib/shell/` (appearance, page change, shortcuts and the
  `?` sheet).
- **A screen's shape:** nothing stands at a screen's top but the screen itself. A list screen
  (Home, All tiles, a folder, the Trash) begins with its one centred heading
  (`page-title.svelte`): Home greets (`#lib/greeting.ts`, a line by the time of day; a line
  whose words carry a line break, `\n` in the message, is said in two beats, and the
  greeting's room is two lines high whatever the line, so the page under it never moves:
  `e2e/shape.e2e.ts` measures it for every line), All tiles, a folder and the Trash say their
  name. A tile's screen begins with the tile: at most the kind's own tools stand above it,
  **flat** on the view's ground and always there (a document's formats, a sheet's tools, a
  board's tools with its look behind one key, a deck's tools; never a bar that floats over the
  content, never a capsule; a dashboard and a page, which an agent fills, have none). With the
  rail hidden, the key that
  shows it sits at the top left: a row of tools leaves room for it (`--screen-lead`), a tile
  without one gets a row's room there (`--screen-lead-row`).
- **The slim footer** (`src/lib/components/bar.svelte`, 28px; 40px on a phone) is the
  window's quiet line about the thing that is open, on every screen but Home: the trail
  (Home › folder, quiet links) and the name (semibold ink; not a second `h1` where the content
  has one), then one quiet state line (saving, else who changed it last) that gives way first
  when room runs out, the faces of who else is here (each in its person hue), and its keys: on
  a tile the panel's three and nothing else (Comments, Version history, Info; the count of
  open comments is in the key's name, not on it), a folder's menu, the Trash's „Empty trash“.
  A right-click on a tile's name there opens the tile menu, a double click renames it.
  **Everything in it is one type size,** the smallest
  (`text-caption`): the name is told by its ink and weight, and so is a state that needs
  attention (not saved, waiting), never by a larger size. **Its keys have no shape and no
  word:** a glyph alone (`variant="quiet" size="icon-sm"`) with its name as the hint over it,
  never a filled key and never a primary one; only a key with no glyph anyone would know
  („Empty trash“) stays a word. **What a screen is for is not in it:** a deck's „Present“
  stands with the deck's tools at the top, as the row's one filled key, and so do a kind's own
  keys. When room runs out
  the state line goes first, then the name shortens; the keys never leave the window. On a
  phone the trail folds into a back caret, which shortens before the name does. A missing or
  broken screen's bar shows only the trail; its body says what happened.
- **On a phone, words and a button never share a row** on a page or in a dialog: the words first,
  the button under them on a row of its own (a dialog's keys stack; `e2e/sharing.e2e.ts` measures
  it for Share). The slim footer is the one row that still holds both.
- **One tile menu** (`src/lib/components/tile-menu/`, `docs/frame.md`): the same rows wherever
  a tile is named (its row in the rail or a list, its tab, its name in the footer; a
  right-click, or a row's ⋯ key), made from one list (`TileActions`): Rename, Move to, Pin to
  sidebar, Pin tab (desktop), Copy link, Copy prompt, Duplicate, Save as template, Export with
  the kind's ways, Move to trash. Never build a tile menu of one's own; a new action for every
  tile goes into that list. A kind's file is made by its view, which offers its ways
  (`offerExport`); the kind declares them in its registry entry (`exports`), and there too what
  „Copy prompt“ says to an agent about one of its tiles (`prompt`). A tile trashed from any of them is
  said to every page (`src/lib/trashed.ts`); the tile's own page hears it and leaves.
- **What a screen offers is said once:** a kind's own key is a `TileAction`
  (`src/lib/live/tile-action.svelte`, in the frame's `actions` row at the top), which draws
  the key and offers the same action to ⌘K; a menu or a lone key offers with `offerActions`
  (`src/lib/screen-actions.svelte.ts`), and so does a key that stands with a kind's own tools
  (a deck's „Present“, from its view). Never put a bare Button into a screen's actions: ⌘K
  would not know it, and `e2e/actions.e2e.ts` compares every kind's screen with ⌘K's rows. An
  action that opens a layer or an editor says `takesFocus`; ways that are the person's own
  names (folders) say `named`.
- **A document** is the paper and, beside it, the margin of threads at the height of their
  passages, in one scroll area. The paper is the view's own ground, not a card, and it is the
  editor (no Edit mode); a comment on the selected words starts from the document's format row.
  A selected thread is the card (never a float shadow), passages are the butter wash, resolved
  ones a dotted underline.
- **The board's tools** are this app's own row (`kinds/board/tool-bar.svelte`), given to the
  engine's Canvas as its child so its keys still reach the canvas; `kinds/board/view.svelte`
  lays the canvas's root out in two rows, which is the one place that styles the engine's
  classes.
- **Kinds:** a kind of artifact lives in `src/lib/kinds/<kind>/` and is named only in the
  registries there (five, `tables.ts` for a kind others read a table out of, and `shared.ts` with
  `shared-views.ts` for one that can be shared by link; `contract.ts`
  says what a kind brings). A new kind touches its own folder and one line in each registry;
  pages and the agent door never switch on a kind, and a kind never imports another kind's
  folder. Charts are the shared parts in `src/lib/charts/` (the theme's four chart colours,
  never cycled). Every kind is live (records in the shared store). After a change to a file
  under `src/` that Convex imports, touch a file in `convex/` if `convex dev` does not push by
  itself. On the screen the things are tiles; code, error codes and the tools' arguments say
  artifact.
- **Headless first:** Hyades (`@klementine/hyades` from npm, its own repository) holds modules
  in plain TypeScript (no DOM, no Svelte) that many apps can use to build a SvelteKit and Tauri
  app. Tabs are the first (`@klementine/hyades/tabs`: the row as data, a drag as numbers);
  `src/lib/desktop/tabs.ts` adds what is this app's (opening, closing, a restart; pinned tabs
  for now, which belong in Hyades' tabs next). A new module
  of that kind goes to Hyades with its tests; the Svelte file measures, feeds it and draws.
  Logic about what this app holds (a sheet's rows summed up, `src/lib/kinds/aggregate.ts`)
  stays here, plain and with a node test.
- **Motion** says where something came from or went, in at most 220 ms, with transforms and
  opacity only, from the theme's tokens, and never for what a key did (docs/look.md, What
  moves). A list that others change uses `src/lib/list-motion.ts`.
- **Pages are thin:** a page renders a Bar and one content component (or, for a document, the
  paper and the thread column); the content component resolves its states (loading, error,
  empty, no-results, data) with one comment each. Errors are the Empty part with
  `role="alert"` and a Reload (`src/lib/components/load-error.svelte`), never a banner; a
  row's own write fails on the row, with its retry.
- **An empty tile says something only where it must:** where a person cannot fill it
  themselves (a dashboard, a page: an agent does), or where it has no surface yet and what it
  is for needs saying (a kanban without a column, a deck without a slide). Then it says what
  the tile is for and has the one key that gets it filled; for an agent that key copies the
  prompt (`src/lib/components/ask-agent.svelte`, the key alone `prompt-key.svelte`), which
  names the tile by its id and never shows it. A surface a person fills (a sheet's grid, a board's canvas, a document's paper)
  shows itself empty, with no words over it.
- **Words** go through Paraglide (`messages/en.json`, `messages/de.json`, same keys; German
  with „du“ and „…“). Sentence case; no „please“, no „!“; errors say what happened, then what
  to do. Error codes map to `err_<code>`; unknown codes fall back to `err_unknown` (warned
  once). `pnpm install` compiles the messages once (`prepare`), so the type check and the
  first `pnpm dev` find them; a build and `pnpm dev` compile them again as they change.
- Code and comments in English; German only in `messages/de.json`.
- Node 24 and pnpm 11. Where they are installed through asdf, call them by the absolute path
  of the install: the shims fail outside an interactive shell.
- **One server:** `pnpm build && pnpm start` runs the app with its database beside it on one
  port (`server/`, `docs/server.md`). Who may ask it anything is decided in `server/gate.ts`
  and nowhere else. Its database program is found or fetched in `server/program.ts`: one
  pinned release with each system's SHA-256; to move to another, change the version and the
  checksums together. The lines it logs while fetching are read by the desktop shell
  (`src-tauri/src/lib.rs`), and `tests/program.test.ts` holds the two sides together.
  `pnpm build` is the Node build; `pnpm build:worker` the Cloudflare one, so server code under
  `src/` uses no Node-only API, and where the database is comes from `convexUrl()` /
  `serverConvexUrl()`, never from `PUBLIC_CONVEX_URL` directly.
- **Pictures** (`docs/pictures.md`): a record names a picture by its reference (`picture:…`,
  `src/lib/pictures/ref.ts`) and never holds a file or an address; a screen turns it into one with
  `usePictureSrc()`, which a shared copy answers from what it brought. A new kind that shows pictures
  does the same, says `pictures: true` on its tools, and gives `KindFile.pictures` out and in. Anything
  that writes records goes through `convex/lib/live.ts`, or its pictures are deleted after a day.
- **The drawing library is ours** (`@klementine/svelte-draw`): what a board lacks is built there, with
  its tests, and carried here as a patch until it is released; never beside it.
- **Comments** (`docs/comments.md`) are one system for every kind, in `src/lib/comments/` and
  `convex/notes.ts` (in code a comment is a `note`; the codes `note_…` are never renamed). A
  kind's screen never builds its own: it tells the room what it points at (`room.point`: what
  is picked, how a thing is shown, whether it is still there), asks for a comment with
  `room.ask`, and marks a thing with `CommentPin`. A kind whose surface takes a comment at a
  place (a board, a slide) lets `usePlacing` wait for the press and keeps the point with
  `place.ts`, never in a form of its own. The panel and the pages never ask which kind
  a tile is. Comments are kept apart from a tile's records, so they are in no file, copy,
  version or search. An agent answers (`comment_answer`); only a person resolves. Nothing about
  an agent is orange: orange is Klementine's.
- **A slide is its own editor** (`docs/slides.md`): what is kept stays Markdown, converted in
  `kinds/slides/prose.ts`. Looking at a deck writes nothing, and a slide the editor cannot
  hold (`held`) is changed as text and never rewritten; a change to the editor or the
  converter keeps both true (`tests/slides-prose.test.ts`, `e2e/kinds.e2e.ts`).
- **Sharing by link** (`docs/sharing.md`): a copy of a tile leaves only on a person's press, and
  holds what the tile shows and nothing else. What a copy of a kind is stands in its `shared.ts`
  (plain code: Convex writes it, the service checks it) and its read-only screen in
  `shared.svelte`, which needs no Convex, no place and no frame; a new field on a record is
  decided there too (does it leave?). `share/` is the service, a second SvelteKit app built from
  its own folder that uses `#lib`; it compiles the words once more without the language cookie,
  because it sets none. A stranger can send it anything: what reads a copy checks it.
- **Desktop app:** `pnpm desktop` (`src-tauri/`, Tauri 2; it needs cargo on the PATH);
  `pnpm desktop:package` makes the installers, which carry Node and the built app
  (`scripts/desktop-app.mjs`), so a package is built on the system it is for, as
  `.github/workflows/release.yml` does on GitHub's runners (docs/desktop.md, Packages). There
  each package is also installed and started (`scripts/start-package.mjs`), and its window
  counts as run once the app knows its person: so the person's account is made by a page in a
  browser, never by the server (`tests/start-package.test.ts` holds it). The
  shell gives the pages no Tauri permission and opens no address but the app's own: keep it
  so, because a page tile runs HTML an agent wrote. One address and one file leave through
  the system instead (the report page in the person's browser, `server.log` in the file
  manager): both are the shell's own, on keys of the bundled start page that hand nothing in
  (`open_report_form`, `show_log`), and no page of the app has such a key. Closing the window
  hides it (`src-tauri/src/background.rs`); whatever brings it forward goes through `reveal`
  there, and
  it never hides where no tray icon could bring it back. The window's tabs are web code
  (`src/routes/desktop`, `src/lib/desktop`), one frame per tab; a page of the app must keep
  working inside a frame of this app (`frame-ancestors 'self'`). A tab's right-click menu is
  the tile menu with „Pin tab“ (docs/desktop.md); a page asks the window to pin a tab only
  through the bridge, which takes a path of this app and nothing else. An installed app says
  when a newer version is out and installs nothing (docs/desktop.md, New versions): its one
  question to GitHub (`src/lib/server/update.ts`) names the client and says nothing else, so
  never add to it, and the address of the download is copied, never opened. To look at the window without
  a person, run it on a virtual display with the Wayland session taken out of its environment
  (`env -u WAYLAND_DISPLAY GDK_BACKEND=x11`), or it opens on the real screen.
- **A report of a problem** (`docs/frame.md`, Reporting a problem) leaves only when the person
  presses Send, and only through this app's own server (`POST /api/report`, `sendReport` in
  `src/lib/server/report.ts`), which says the app and its version itself: a page never talks
  to another host. What is shown is what is sent (`reportText` makes it fit `REPORT_MAX`). The
  other side is the site's `/api/support`, and a copy somebody installed keeps sending the body
  `tests/report.test.ts` holds letter for letter: change it only together with the site's
  tests, and the site only ever accepts more. Every answer this app does not know is one case,
  „not sent“. No test sends a report: one that presses Send answers it itself, and the server's
  route is only asked what it refuses before it sends anything on. There is one dialog for it
  (`src/routes/_lib/components/report-dialog.svelte`, around every page): whatever offers a
  report opens it with `problem.ask()` (`report.svelte.ts`), never with a form of its own.
- Checks: `pnpm lint`, `pnpm test`, `pnpm check`, `pnpm build`, `pnpm build:worker` with
  `pnpm exec wrangler deploy --dry-run` (CI runs all of them). `pnpm test:database` runs a
  card's query against a real Postgres (Docker; CI too): a change to `src/lib/queries/` runs it,
  since the made-up server there only answers as it was written to. `pnpm e2e` (Playwright, `e2e/`)
  runs the frame's paths against the local app (`pnpm convex` and `pnpm dev` running) and
  puts every screen of the frame through axe (`a11y.e2e.ts`); a change to the frame (rail, ⌘K,
  Trash, Settings, a tile's bar or panel) runs it too, and a new screen of the frame gets its
  line there. Its tests make their own tiles and delete them. While it runs, write nothing
  inside the repository: the dev server reloads the page and a test waits until its limit.
- Commits: `<gitmoji> <type>(<scope>): <subject>`. Never deploy without asking.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
