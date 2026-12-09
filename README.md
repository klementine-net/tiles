# Tiles

The documents, sheets, boards, slides, dashboards, pages and kanbans a team and its agents
make together. People write in the browser, agents read and change the same tiles over MCP, and
everyone sees the others live: who is here, and where their caret, their cell or their pointer
is, each person in a colour of their own.

![A document in the Tiles desktop app: tabs along the top, the sidebar, a comment beside the passage it is about, and at the foot the agent that changed the document last](docs/img/window-document.webp)

> [!WARNING]
> **Early development.** Tiles is young and growing fast: what it keeps and the tools agents
> call may change between versions. It runs on one computer today; teams are the next step
> ([sign-in](docs/sign-in.md)). A page tile runs HTML that an agent wrote in every viewer's
> browser: read [what its sandbox holds](docs/pages.md) before you open pages to agents on a
> shared server. Each page under [docs/](docs/) says what is built and what was checked.

## What is in it

A **tile** is one thing a team works on. Every tile has a kind:

| Kind                            | What it is                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| [Document](docs/documents.md)   | Text kept paragraph by paragraph, with comments in the margin beside its words     |
| [Sheet](docs/sheets.md)         | A spreadsheet with formulas, kept cell by cell                                     |
| [Board](docs/boards.md)         | A whiteboard: shapes, pen, arrows, text, sticky notes, pictures, frames            |
| [Slides](docs/slides.md)        | A deck written on its slides, kept as Markdown; the words pick each layout         |
| [Dashboard](docs/dashboards.md) | Cards (a number, a line, bars, a table, text) that read a sheet or a SQL query     |
| [Page](docs/pages.md)           | A small app a team uses together, such as a poll or a checklist, written as HTML   |
| [Kanban](docs/kanban.md)        | A plan in progress: columns for its stages, a card for each step, moved as it goes |

- **Live.** Every kind is kept as records in one shared store, so two people, or a person and
  an agent, change different parts of one tile at the same time, and every open screen follows
  only what changes. [docs/live.md](docs/live.md)
- **The frame.** Home, a sidebar with the tiles in their folders and each person's pins, every
  tile by kind, search over titles and the words inside tiles (⌘K), the Trash, version history,
  and files in and out (Markdown, CSV, JSON). [docs/frame.md](docs/frame.md)
- **Comments** on every kind: on a thing in a tile (a passage, a slide, a shape, cells, a card),
  at any place of a board or a slide, or on the whole tile, each with a number. An agent reads and answers them; a person marks
  them as done. [docs/comments.md](docs/comments.md)
- **Pictures** in documents, slides and boards: pasted, dropped, chosen, or drawn by an agent. They
  go along in a file and in a shared copy. [docs/pictures.md](docs/pictures.md)
- **Agents.** Any MCP client works on a workspace's tiles with a token. Twenty-nine tools: one
  that lists the tiles, two for comments, four for documents, three for each other kind (`<kind>_create`,
  `<kind>_read`, `<kind>_edit`), two more for dashboards (their connections, a query run), and two
  for pictures (`picture_add`, `picture_read`).
  In the desktop app one more puts a tile on your screen when you ask for it (`tiles_show`).
  [Connect an agent](#connect-an-agent)
- **Data from databases.** A dashboard's card can run a SQL query on a database through its
  MCP server, the same kind of connector agents use: a workspace's connections are added in
  Settings, their tokens stay on the server, and Tiles runs only queries that read.
  [docs/dashboards.md](docs/dashboards.md)
- **Share by link** (off for now). A copy of a tile for someone without Tiles: they open the
  link, look at it and save it, with no account. It is there for 30 days, and nothing leaves
  until you press Share and make a link. Tiles offers Share only when `SHARE_URL` names a
  sharing service, such as one of your own from `share/`. [docs/sharing.md](docs/sharing.md)
- **Three ways to run it:** as one server with its database beside it, as a desktop window
  around that server, and for development.
- English and German, light and dark. How the screens are laid out, and why:
  [docs/look.md](docs/look.md)

Tiles is a SvelteKit app on [Convex](https://www.convex.dev).

## Get the desktop app

Each [release](https://github.com/klementine-net/tiles/releases/latest) has an installer for
macOS (Apple silicon), Windows and Linux (a `.deb` and an AppImage): download the file for
your system and open it. The app needs nothing else on the computer. Its first start fetches
the database program (50 to 65 MB), and what you make is kept in a folder on your computer.

The installers are not signed: macOS asks for the app to be opened from Privacy & Security the
first time, and Windows shows SmartScreen's warning. A script installed and started each of
0.0.4's five files on a GitHub runner of its system, and each came up; it presses nothing in
the window, and no person has opened the macOS or the Windows installer yet. The files of
0.0.3 were not started. A new version is a new download. From 0.0.4 on the app says in Settings when a
newer one is out (it asks GitHub once a day, which Settings turns off) and installs nothing by
itself; 0.0.3 does not look. [docs/desktop.md](docs/desktop.md)

## Report a problem

A problem is reported at [klementine.net/support](https://klementine.net/support): it reaches
the makers of Tiles as an email, and nobody else. In versions after 0.0.4, „Report a problem“
(in ⌘K on any screen, and in Settings, General) opens a dialog in the app: you write what
happened, it shows the report it put together (the version, the system, the app's last log
lines) whole, and sends both when you press „Send report“. Nothing of it leaves before that.
Whoever would rather open an issue finds the
form [on GitHub](https://github.com/klementine-net/tiles/issues/new?template=bug.yml);
issues are public. [docs/frame.md](docs/frame.md)

## Run it

From source, with Node 24.13 or newer and pnpm 11:

```sh
pnpm install
pnpm build
pnpm start         # http://localhost:3000
```

One process and one port: it starts the database beside the app, with its data in one folder
(`data/`), and serves the app. The first start fetches the database program, 50 to 65 MB by
system, from the backend's releases on GitHub, and keeps it for every later start. It listens
on this machine only and nobody signs in; listening beyond the machine is refused, because the
password that needs is not built. [docs/server.md](docs/server.md)

## For development

The app with hot reload, on Convex's development tool:

```sh
pnpm install
pnpm convex        # the local database on :3240 (no account; its data in .convex/)
pnpm dev           # http://localhost:5180
```

The first `pnpm convex` on a fresh clone asks two things: whether to log in to Convex (choose
„Start without an account“) and whether to continue. It then stops at a variable that is not
set. Leave it running and set the deployment's variables in a second terminal; it carries on
by itself:

```sh
pnpm exec convex env set KINDE_ISSUER_URL unconfigured
pnpm exec convex env set KINDE_CLIENT_ID unconfigured
pnpm exec convex env set DEV_USER_ID dev
```

Without a sign-in provider set up, everyone who opens the app is one local person;
`DEV_USER_ID` is that person's id, and any name will do. They are called „Dev user“ until
`DEV_USER_NAME` names them or they choose a name in Settings.

## The desktop app

```sh
pnpm build
pnpm desktop       # builds the shell with cargo and opens the window
```

A Tauri window around the one server, with tabs: one page of the app per tab. Closed, it stays in
the tray, so your agents still reach it. It needs Rust.
`pnpm desktop:package` makes the installers for the system it runs on; the ones attached to a
release are built the same way, one system each. [docs/desktop.md](docs/desktop.md)

## Connect an agent

Any MCP client that speaks Streamable HTTP with a bearer token can work on a workspace's
tiles. Home offers it under „Connect your agent“ until an agent of yours has made its first
tile: choose the agent, run the command it shows, ask for something. More agents connect in
Settings, Agents, with a token you name (after the agent or the machine). A token is shown
once; only its hash is kept, and Revoke in Settings ends it at once.

**Claude Code** keeps the token in its own MCP settings, with `--scope user` for every folder:

```sh
claude mcp add --scope user --transport http tiles https://<host>/mcp --header "Authorization: Bearer <token>"
```

**Codex** reads the token from an environment variable, so the `export` line belongs in the
shell's profile as well:

```sh
export TILES_TOKEN="<token>"
codex mcp add tiles --url https://<host>/mcp --bearer-token-env-var TILES_TOKEN
```

Tiles shows both with the real host and token filled in. The tools: `tiles_list` (the
workspace's tiles); `comments_read` and `comment_answer` (what people asked for on a tile of
any kind, and the agent's answer); for documents `document_write` (a new one, or a whole new text for one),
`document_read` (its blocks with their ids), `document_edit` (change blocks by id) and
`document_notes` (the comments on its passages); for a sheet, a board, slides, a dashboard and a page
`<kind>_create`, `<kind>_read` and `<kind>_edit`; for a dashboard also `dashboard_connections`
(the databases its cards can query) and `dashboard_run` (run a card's query, or try one); for
pictures `picture_add` and `picture_read`; in the desktop app also `tiles_show` (bring the window forward on a tile, when you ask to see it). Each
kind's page under [docs/](docs/) says what its tools take. An edit can carry the revision of the agent's last read, and is then
refused when it would write over something that changed since.

## Sign-in, teams and deploying

Without configuration the app has one local person. Sign-in and teams are built on
[Kinde](https://kinde.com) (a workspace is a Kinde organisation) and tested on this side only:
[docs/sign-in.md](docs/sign-in.md). Running it as a Cloudflare Worker with Convex's cloud is
described in [docs/deploy.md](docs/deploy.md); nothing has been deployed that way.

## Checks

```sh
pnpm lint          # prettier, eslint
pnpm test          # node --test over tests/, then vitest over convex/*.test.ts
pnpm test:database # a dashboard card's query against a real Postgres (needs Docker)
pnpm check         # svelte-check
pnpm build         # for Node
pnpm build:worker && pnpm exec wrangler deploy --dry-run   # for a Worker; uploads nothing
pnpm share:build   # the sharing service; then `pnpm share:e2e` for its browser tests
```

CI runs all of them. `pnpm e2e` runs the end-to-end tests in the Chrome installed on the
machine, against the local app (`pnpm convex` and `pnpm dev` running first): the frame's
paths, each kind from an empty tile to something kept, the desktop window's tabs, and every
screen through axe in light and dark. CI does not run them yet. They make their own tiles and
delete them; a run that fails can leave tiles named „E2E …“ in the local workspace.

## This repository

```
convex/                 the database's functions: the schema, people and workspaces, projects, tiles
                        (the frame), live + agent (what is inside a tile), notes (comments), tokens, pins, search,
                        history, purge + crons, connections + queries (a dashboard's databases);
                        lib/access (who reaches what), lib/live
src/lib/kinds/          one folder per kind (document, sheet, board, slides, dashboard, page,
                        kanban), the contract a kind fulfils, the registries that name the kinds,
                        and what kinds share
src/lib/pictures/       pictures in tiles: the reference, a file told by its bytes, in and out of files
src/lib/comments/       comments on every kind: a thread, its pin, what a tile's screen points at
src/lib/charts/         line, bar, sparkline, legend, tooltip, and the arithmetic under them
src/lib/live/           what live kinds share: sync, the conflict check, presence, the frame around a
                        live screen, another tile's table on a screen
src/lib/server/         sign-in (OpenID Connect), the session, the agent's door, an agent's edit
src/lib/queries/        a dashboard card's query: the SQL it may run, a small MCP client, an answer
                        read as a table
src/lib/registry/ui/    the design system's components (installed by its CLI, not edited here)
src/lib/klementine/     the design system's theme (not edited here)
src/lib/shell/          appearance, page change, keyboard shortcuts and the ? sheet
src/lib/components/     parts every screen uses: the bar, a tile's menu, dialogs, the load error
src/routes/             Home, All tiles, a folder, a tile, the Trash, sign-in, /mcp, /api/*, the desktop
                        window
server/                 the app as one process (Node only): the launcher, the database program (found
                        or fetched), the database beside the app, the one port, the gate (who may
                        ask), the proxy to the database
share/                  the sharing service: the page behind a shared tile's link (docs/sharing.md)
src-tauri/              the desktop app's shell (Rust, Tauri 2)
messages/               every word on the screen, in English and German
tests/, e2e/            node tests; end-to-end tests (Playwright)
docs/                   how each part works, what is not built, what was checked
```

`AGENTS.md` holds the rules the code follows, for people and for coding agents.

## Built with AI

Tiles' code, tests and documentation are written by AI coding agents (Claude Code), directed
by the project's maintainer. What was checked, and how (by which tests, or by an agent trying
it in a headless browser), stands in the pages under [docs/](docs/), next to what is not
built and what nobody has verified.

## Credits

The board is [svelte-draw](https://www.npmjs.com/package/@klementine/svelte-draw), the
sheet is [svelte-sheet](https://www.npmjs.com/package/@klementine/svelte-sheet), the kanban is
[svelte-board](https://www.npmjs.com/package/@klementine/svelte-board) and the rules of the
desktop window's tabs are [Hyades](https://www.npmjs.com/package/@klementine/hyades), four
libraries by the same author. The data lives in [Convex](https://www.convex.dev),
people's presence runs on its presence component, a document's editor is
[TipTap](https://tiptap.dev), the desktop window is [Tauri](https://tauri.app), the controls
are built on [bits-ui](https://bits-ui.com), the keyboard shortcuts run on
[TanStack Hotkeys](https://tanstack.com/hotkeys) and the icons are
[Phosphor](https://phosphoricons.com).

The comments in a document's margin follow the review room of
[roughdraft](https://github.com/Lex-Inc/roughdraft), and the function that places them is
ported from it (MIT). The sidebar and the Settings dialog follow the shape Notion and AFFiNE
made familiar. Tiles is an independent project and is not affiliated with any of them.

The orange face on Home and in the icon is Klementine: Tiles is a Klementine product.

## Licence

[MIT](LICENSE). Use it, change it, ship it; keep the copyright notice.

The database program the one server fetches is Convex's backend, which has its own licence,
the [Functional Source License](https://github.com/convex/convex-backend/blob/main/LICENSE.md)
(FSL-1.1-Apache-2.0).
