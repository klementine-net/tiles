# The desktop app

A window around the one server, with a row of tabs and one page of the app per tab. Proven on
Linux only. It is packaged for macOS, Windows and Linux as installers that carry everything
they need (Packages, below), attached to each release on GitHub; the Linux package has been
run, the others not yet.

## Run it

```sh
pnpm build
pnpm desktop       # cargo run in src-tauri: builds the shell, opens the window
```

A Tauri window around the one server of [server.md](server.md) (`src-tauri/`, Rust; it needs
Rust's cargo on the PATH).
It opens at once on a small bundled page (`src-tauri/fallback/`), starts `server/start.ts`
with the data in the system's folder for the app (`~/.local/share/com.simon-lund.tiles/data`
on Linux, or `TILES_DATA_DIR`), and moves to the app when the server says it is open. The page
shows the app's icon and, under it, a line for each step of the start as the server's log
reports it (the server, fetching the database program, the database, setting up a new
version's functions, opening), so a slow first start says what it is waiting for. A start
that stops shows, instead, what happened in plain words and the one key that helps: „Choose
folder“ where the data folder can't be used (the system's folder picker; the choice is kept in
the app's settings folder as `data-folder`, and `TILES_DATA_DIR` still comes first), „Try
again“ where starting anew may help, none where the person can do nothing. The server writes a
code for what stopped it into its log (`[start] stopped: <code>`, `server/start-error.ts`), and
the page has words for every code; the log itself stays in the data folder (`server.log`). A
stop the person cannot settle (the database or this version did not start, the computer is not
supported, the reason is not known) also says how to report it, with two smaller keys: „Report
the problem“ opens the report page in the person's browser (klementine.net/support, with the
app and its version named in the address and nothing else), and „Show the file“ picks
`server.log` out in the system's file manager (on a Linux whose file manager cannot pick a file
out, its folder is opened). Where the shell could start nothing to open the address, or nothing
showed the file, the page shows the address or the path instead; a browser or a file manager
that starts and then fails is not noticed. All of these keys are commands of the shell (`start_again`, `choose_data_folder`,
`open_report_form`, `show_log`) that only the bundled page may call
(`capabilities/start-page.json` names no remote address, and each command checks the page
again): the app's pages, where a page tile runs HTML an agent wrote, never reach them.
The two that open something take nothing from the page: the address and the file are the
shell's own. Tauri's opener plugin opens them, called from the shell only: it puts no script
into a page, and no page is allowed one of its commands. Closing the window
keeps all of it running (In the background, below). Quitting stops the server and its database;
so does killing the app (Linux). Opening it a second time brings the first window forward. Its
own ports are 47610 (the app, and `http://localhost:47610/mcp` for
agents) and 47611, 47612 (the database), fixed so that what the browser keeps and the address
an agent was given stay valid.

- **In the background** (`src-tauri/src/background.rs`): closing the window hides it, and the
  server goes on, so the person's agents still reach their tiles. Tiles stays in the system tray:
  its icon's menu opens the window again, with its tabs as they were, or quits; a click on the
  icon opens it too (Windows; a Linux tray knows only the menu). The first time, a notification
  says that it keeps running. Both speak the system's language, German or English. On a Mac
  there is no tray icon: the app stays in the Dock, and a click there opens the window. Where no
  icon could be seen, closing the window quits, so there is always a way back: on a Linux
  desktop without a tray (GNOME by itself shows none, Ubuntu's does), and while a first start
  has not got as far as the app.
- **An agent brings it forward:** `tiles_show` puts the window in front, on one tile or on Home,
  in the tab that has it or a new one; its description tells the agent to call it only when the
  person asks to see something. Only a server the desktop app started lists it. The token is
  checked first, then the server runs the app a second time with `--show` and the page
  (`server/window.ts`), which reaches the first one as any second launch does. `tiles --show /`
  does the same from a terminal. It shows Home or a tile and nothing else. On Wayland a window
  may not raise itself, so one that stands behind others is closed and opened again.
- **The window** (`src/routes/desktop/_lib/desktop-window.svelte`): at the left, full
  height, the rail, the window's own and one for all tabs. Beside it the row of tabs, and
  under the row, past a fine line, one page of the app per tab, each in a frame of its own and
  drawn without a rail (the server knows a page is fetched for a frame from the request's `Sec-Fetch-Dest`,
  which WebKitGTK sends as Chrome does; a browser that does not say is found out once the
  page runs). The rail acts on the tab in front: a place opens there (Ctrl click or the
  middle button: in a tab of its own), Search and Settings open over that tab's page, and
  the rail marks where that tab is. In the window the rail also carries Back and Forward.
  The window's own page never goes anywhere: a move away from it is shown in the tab in
  front instead.
- **Tabs** (rules in `src/lib/desktop/tabs.ts`, what window and tab tell each other in
  `bridge.ts`): a tab keeps its scroll place, what was typed and its Undo while another is in
  front. „+“ or Ctrl T opens a tab on Home; a plain click opens a tile in the tab itself,
  Ctrl click or the middle button in a tab behind it (with Shift, in front); Ctrl W, the
  middle button on a tab or Delete on it closes it; Ctrl Tab steps. The tabs come back after
  a restart. Back undoes the last move in the window, and the tab it happened in comes to the
  front. The same page works in a browser at `/desktop`, which is how the browser tests
  drive it. Search or Settings, opened over a tab's page, do not cover the rail.
- **A tab's menu:** a right-click on a tab on a tile opens the tile menu (the same as on its
  row in the rail) with „Pin tab“; a tab on another page has „Pin tab“ alone
  (`tab-menu.svelte`). A double click on a tile's tab renames the tile. „Pin tab“ in a tile's
  menu anywhere else (the rail, a list in a tab's page, a tile's name in its footer) pins the
  tab on that tile, or opens one pinned; the window tells the tabs' pages which pages are
  pinned (`tab-pins.svelte.ts`, the bridge's `pin` and `pins`).
- **A pinned tab** stands first, with a pin before its name and no close key, and the middle
  button leaves it; Ctrl W and Delete still close it. More pinned ones stand in the order they
  were pinned; unpinned, a tab goes to the start of the others. Pins come back after a
  restart. The rules are this app's for now (`ordered`, `pinnedPage` in
  `src/lib/desktop/tabs.ts`), not yet Hyades'.
- **A tab's width** is 220px whatever its title (a longer one ends in an ellipsis, and its
  whole name is in a hint while the pointer rests on it), so „+“ stands right after the last
  tab.
- **More tabs than fit:** they shrink to 104px each, then the row scrolls inside itself and
  never pushes its end („+“, the window's keys) out of the window. The tab in front is
  brought into view, a plain wheel over the row moves it sideways, and an end where tabs go
  on fades out. A page that only says a new name or address does not move a row someone
  scrolled.
- **A tab moves to another place** by dragging it: it comes to the front and follows the
  pointer, the others step aside once it covers more than half of them, and near an end of a
  scrolling row the row is carried along. Let go, it glides the rest of the way into its
  place. The tab holds the pointer, so the drag goes on over the pages under the row; Escape
  puts it back. The same from the keyboard, for the tab in front: Ctrl (⌘) Shift Page Up and
  Page Down, in the row and from inside a page (listed in the `?` sheet). A moved tab keeps its page: frames never change their order. Built on
  pointer events, not on the browser's drag and drop: on Windows that one does not reach a
  page in a Tauri window while the shell's own handler for dropped files is on, which is
  Tauri's default and what this shell leaves (Tauri's note on `dragDropEnabled`). Not built:
  dragging with a finger (a touch scrolls the row), a tab dragged out into a window of its own.
- **Tabs without a screen** (`@klementine/hyades/tabs`, from npm): the rules of the row
  in plain TypeScript, with no DOM and no framework, so that others can build their own row
  on them, in Hyades' own repository with its own tests. The row as data (`activated`,
  `stepped`, `moved`, `shifted`), and a drag as numbers (`pressed`, `dragged`, `aside`,
  `nudge`): the caller measures its tabs and feeds the pointer in, and gets back how far the
  dragged tab is from its place, which tabs stand aside, and the place it lands on. What is
  this app's stays in `src/lib/desktop/tabs.ts`: opening and closing a tab, what a new tab
  shows, what comes back after a restart. This app's row (`tab-strip.svelte`) is one screen
  built on it.
- **The row of tabs is the window's title bar.** The system's title bar is gone (on a Mac
  its three buttons stay, over the row's start): the row's free room moves the window, and at
  its end are the keys to minimise, maximise and close; the rail's head, in the same strip,
  moves the window too. That is all the pages may ask of the
  shell (`src-tauri/capabilities/default.json`: move, minimise, maximise, close, which hides it; no files, no
  shell, no menus, no other windows), and only the window's own page has the bridge to ask
  with: inside a page tile's sandboxed frame there is none. The window goes to this app's own
  address and nowhere else; another site's address is refused and nothing is opened for it.
- **A firewall that asks about new programs** (it can deny the new binary): the shell learns
  from the server's log that the app is open, so the program itself needs no connection. The
  window's requests are the system web view's. The server needs the network once, on its first
  start on a machine without the database program: Node fetches the program from github.com
  and `release-assets.githubusercontent.com`, where GitHub keeps the file, and the bundled
  page says so while it does (the shell reads the server's log for it).
- **Proven** (Linux, WebKitGTK 2.52, on a virtual display): the window draws the app and the
  tabs; a second launch ends by itself; the app killed with `kill -9` takes its server and
  database with it; the server killed, then a new start, comes up; a start that fails shows
  why and where the log is; a tile's Export lands in the Downloads folder, under its own
  name (the shell says where on its error stream, the window does not). A hostile page tile
  (the browser test's, with more ways out) got no HTTP request to another server, could not
  read the app's page or the window's, had no storage, and saw no Tauri object; and the
  window takes a tab's words from its tabs' own pages only, not from a frame inside one
  (`e2e/desktop.e2e.ts`). The tabs themselves are proven in Chrome (`e2e/desktop.e2e.ts`, with
  axe in light and dark) and their rules in `tests/tabs.test.ts`.
- **Proven, closing and coming back** (Linux, on a virtual display with a session bus of its
  own and no network but this machine's): the window closed, the server and the agent door
  answer; `tiles_show`, a second launch and the menu's „Open Tiles“ each bring the window back
  with its tabs; a wrong token and a tile that is not there move nothing; „Quit Tiles“ ends the
  server; with no tray on the bus, closing quits. The tray and the notifications there were the
  test's own programs.
- **Not working or not verified:**
  - The tray icon and the notification as a real desktop draws them, and whether GNOME on
    Wayland puts the window in front when an agent shows a tile.
  - The bundled page's words while the server fetches its database program: the shell's code
    for them passes its compiler, and a node test holds the log lines it waits for, but the
    window has not been opened on a machine without the program. Its log of the steps and
    its error pages were rendered in headless Chrome with the lines a start writes, not yet in
    the window.
  - Copy link, Print and file Import in the window (nothing could click there on the virtual
    display; Export was pressed by a script).
  - The window says nothing after an Export, so the person has to know to look in Downloads.
  - A link to another site (it does nothing: opening the system browser from here needs a way
    that agent-written HTML cannot use).
  - The start page's two keys for reporting a stop were pressed in no window, on any system:
    that the browser and the file manager then open was not tried, and neither was a browser
    started from the AppImage, which inherits the settings its start script makes for GTK.
    The page's side (which command a key calls, what stands there after a refusal) runs in
    headless Chrome with a stand-in for the shell (`e2e/start-page.e2e.ts`).
  - A real display (NVIDIA and Wayland) has shown the window with the system's title bar,
    which the row of tabs has since replaced.
  - Moving and resizing the window by its own row could not be tried on the virtual display.
  - macOS and Windows: a script has started the app on both (Packages), and a picture of each
    screen shows the window with its row of tabs and Home. Never tried there: the Dock, the
    tray, moving the window by its row, the row's own keys, closing and coming back. In the
    pictures of the Mac's window the system's three buttons stand higher than the row's keys,
    and in the rail's head, where the other systems show the wordmark, there is only a small
    mark beside them.

## Packages

An installed app needs nothing else on the computer: the package carries Node and the built
app, and the database program is fetched on the first start as `pnpm start` does it
([server.md](server.md)).

```sh
pnpm desktop:package                    # every installer this system makes
pnpm desktop:package --bundles deb      # one kind
```

`desktop:package` is `tauri build` with `src-tauri/tauri.bundle.conf.json` merged in, which
first runs `pnpm build` and `scripts/desktop-app.mjs`. That script stages what the package
carries: the build, the server, the database's functions and the part of `src/lib` they read,
and the packages they need at run time, installed for this system as plain folders (no links,
no install scripts; esbuild's program, which the push of the functions uses, comes as a
package of its own); and a copy of the Node that runs it, named `tiles-node`, with Node's
licence. So a package is for the system it was built on. `pnpm desktop` from a checkout reads
none of it.

At run time the shell finds the app in its resources and `tiles-node` beside its own program
(`server_place` in `src-tauri/src/lib.rs`); `TILES_NODE` names another Node. The app's folder
may be read-only: the server writes only to the data folder. On Windows the shell stops the
server and its database together (`taskkill /T`), and the server reads a process's command line
through PowerShell, where other systems use `ps`.

The installers are made by `.github/workflows/release.yml` on GitHub's runners, one per system
(Linux x64: `.deb` and AppImage; macOS on Apple silicon: `.dmg`; Windows x64: an NSIS
installer). A tag `v*` makes a draft release with them, which the maintainer publishes; a run
started by hand keeps them on the run. No installer is made for a Mac with an Intel processor
any more. The builds of 0.0.1 to 0.0.4 made one, and the notice of a new version reads a
release's number only: an app installed from one of them will name a newer version that has
no file for that Mac.

Each installer is then installed and started on a runner of its system, on a new data folder
(`scripts/start-package.mjs`). The release build does it with what it has just built, on the
runner that built it, and the job fails when a package does not come up.
`.github/workflows/start.yml`, started by hand with a release's tag, does it with the files of
a release that exists, a draft too, on runners that built nothing and so have only what the
installer brings or asks for. A start has to show three things:

- **Its server is up:** the app's address answers with the app's page.
- **Its own window ran the app:** the app knows its person. On a new data folder it knows
  nobody until a page of it has run in a browser, which makes the person's account, and the
  script loads no page: the only browser there is the package's window.
- **The server is the package's own:** the Node the package carries runs under the app. An
  app that finds none of its own files starts the server of the checkout it was built from,
  where one lies at the same place, and on a runner one does.

A server that says its start stopped ends the wait at once, and a start that failed prints the
server's lines, the app's own, and the names of what the package holds.

The `.deb` is installed with apt, so what it says it needs comes with it. The AppImage unpacks
itself instead of mounting itself, so what is inside it is started and the mount is not. The
app is copied out of the `.dmg` into `/Applications`, and the Windows installer runs without
its questions. On Linux the window runs on a virtual display. What a start left is kept on the run: the server's
lines about its start, the app's own, and a picture of the screen where the system gives the
script one. What a start cannot show: nobody looks at the window, and the warning for an
unsigned app does not come up, because a file a script fetched does not carry the mark a
browser's download does.

- **Proven:** the Linux `.deb`, built on Linux with `pnpm desktop:package`.
  - 0.0.1 (108 MB, 335 MB installed): unpacked, made read-only and started on a virtual
    display with its own data folder, it pushed the functions from inside the package, answered
    on its port with the app's page and with the agent door's 20 tools, and took its server and
    database with it when it was stopped. The run used this machine's Node through
    `TILES_NODE`; the packaged `tiles-node` was run for its version only.
  - 0.0.2 (113 MB as a file): unpacked and made read-only, its server was started as the shell
    starts it, by the packaged `tiles-node`, on a data folder and ports of its own. It pushed
    the functions from inside the package and answered with the app's page and the agent
    door's 29 tools. The browser tests ran against it (`pnpm e2e` with `E2E_BASE_URL`): 83
    passed and 6 were skipped (sharing is off); the one that asks for the development server's
    person by name cannot pass here, and one about a document's pictures failed in that run and
    passed when its file was run again. The window itself was not started for 0.0.2:
    `src-tauri/` differs from 0.0.1 in the version only.
  - **0.0.2 on data of 0.0.1:** on a copy of a data folder that 0.0.1 had filled (seven tiles:
    a document, a board, a sheet, a page, two decks, one of them empty, and an empty dashboard;
    no filled dashboard),
    the package pushed its functions, a script opened every tile in Chrome without a window and
    none showed an error, and the browser tests about comments, a sheet, a kanban and „Copy
    prompt“ wrote to it and passed.
  - **0.0.3, built and read, not started:** the `.deb` (113 MB as a file) was unpacked and
    read without starting anything in it: the package says 0.0.3 and so does its server's
    agent door, the sheet's engine inside is 0.6.0, and the record types its data layer keeps
    for a sheet include `row`. Its server was not started: the firewall of the machine it was
    built on asks about a new program, and that was left alone. The build there made the
    `.deb` and then stopped at the AppImage, whose tool (linuxdeploy) did not run on that
    machine. What was run instead is the same code from the checkout, on the checkout's Node,
    as one server (`pnpm build`, `pnpm start`), on the commit before the six places that say
    the version were changed. On an empty data folder the browser tests ran against it
    (`pnpm e2e` with `E2E_BASE_URL` and `E2E_CONVEX_ENV_FILE`): 84 passed, 6 were skipped
    (sharing is off) and 2 failed: the one that asks for the development server's person by
    name, which cannot pass here, and the one about a document's pictures, the same that
    missed in 0.0.2's run, which passed again when its file was run again. The shell
    (`src-tauri/`), the server's start (`server/`) and the package's build differ from 0.0.2
    in the version only.
  - **0.0.3 on data of 0.0.2:** on a copy of the data folder an installed 0.0.2 runs on (seven
    tiles; the one sheet among them was empty), that server pushed its functions, and a
    script opened every tile in Chrome without a window and none showed an error. The script
    typed three numbers and their sum into the sheet, put a row in above them with the keys
    and took it out again: the cells stood one row lower and then as before, each time also
    after the page was loaded again. The browser tests about comments and a sheet wrote to
    the copy and passed (6 of 6), and every tile opened again after them.
  - **0.0.3 installed over 0.0.2:** that `.deb` was then installed on the machine it was
    built on, over an installed 0.0.2 and on its data (a copy of the folder was kept first),
    and started there. Its server pushed its functions from inside the package and answered
    on its port, and the same script opened all seven tiles in Chrome without a window; none
    showed an error. The script did not look at the app's own window, and wrote nothing.
  - **0.0.4 on data of 0.0.3:** no package of 0.0.4 was built or started on that machine. What
    was run is the checkout's build of the release's commit, as one server: on a copy of the
    data folder an installed 0.0.3 runs on (seven tiles) it pushed its functions, and the
    script opened every tile in Chrome without a window; none showed an error, and the script
    wrote nothing. Between the two versions nothing changed in how the data is kept. On an
    empty data folder the browser tests ran against the same code as it was before the version
    was set and one comment in the theme changed: 88 passed, 6 were skipped (sharing is off)
    and 1 failed, the one that asks for the development server's person by name; it passed on
    the development server. The one about a document's pictures misses in some runs, with
    0.0.4's changes and without them (4 of 12 runs, and 2 of 6 on the commit before the new
    look): after Ctrl+A its Backspaces can start before the caret has left the selection, and
    then they delete the whole document.
- **Built:** the workflow made the installers of all four releases (0.0.1 to 0.0.4: the
  `.deb`, the AppImage, both `.dmg` and the Windows installer), all four runners without an
  error in a build. For 0.0.3 the Apple silicon job was cancelled before it began, because
  GitHub had no runner free for it, and built on a second start. The `.deb` files installed
  for 0.0.2 and 0.0.3 were built on the machine they ran on, not by the workflow.
- **Started by a script, on GitHub's runners:** the five files of 0.0.4's draft were installed
  and started by `start.yml`, each on a runner of its system that had built nothing (Ubuntu
  22.04, macOS 15 on Apple silicon and on Intel, Windows); each file's SHA-256 in the run is
  the draft's. All five came up on a new data folder. The Node each package carries ran its
  server, which fetched the database program for its system (the AppImage, started second on
  its runner, found it kept), started it, pushed the functions and answered with the app's
  page 6 to 21 seconds after the start; the package's window had run the app at most two
  seconds later. A picture of each screen shows the window with its row of tabs and Home. No
  person started them, nothing was pressed in a window, and the warning for an unsigned app
  did not come up there. The packages of 0.0.1 to 0.0.3 were not started.
- **Started inside a build:** a build started by hand (no tag, so no release) installed and
  started what it had just made on the runner that made it: the `.deb` and the AppImage on
  Linux, the installer on Windows, the `.dmg` for Apple silicon and, while it was still
  built, the one for an Intel Mac. All five came up, by the same three things as above. The
  Apple silicon job began on its third start: twice GitHub had no runner free for it. A second
  such build, the first without the Intel Mac and with the shell's commands for reporting a
  stop, made and started the four packages of its three systems; its Apple silicon job waited
  ten minutes for a runner (GitHub's note on the job: capacity for those runners is short).
- **A Mac's app in a folder reached through a link** does not find the files it carries: the
  window's framework refuses to say where the program is when its path has a link in it, the
  shell then looks where it was built, and the window says that Tiles couldn't start, without
  the reason. The script's first two runs put the app into the system's temporary folder,
  which a Mac reaches through one (`/var`), and both `.dmg` failed there for that reason
  alone. `/Applications` has no link on its way.
- **Not yet:** the packages are not signed: macOS asks for the app to be opened from Privacy &
  Security the first time, and Windows shows SmartScreen's warning. Neither has been met:
  nobody has opened a downloaded installer on a Mac or on Windows. The build signs nothing
  (`bundle.macOS.signingIdentity` is not set), and the Mac's app as a whole carries no
  signature: the draft's file for Apple silicon has no `_CodeSignature` folder in it. What
  its two programs carry by themselves was not read. Tauri's documentation says that a Mac
  with Apple silicon wants a signature on every app from the internet, so a downloaded app
  may be refused there outright; that has not been tried. Signing needs a paid
  developer account for each system. The app does not update itself: it says when a newer
  version is out (New versions, below), and the new version is a new download.

## New versions

An installed app says when a newer version is out, and installs nothing. This is in 0.0.4 and
the versions after it: 0.0.3 and the ones before it do not look.

- **What it asks.** The app's server asks GitHub for this project's latest release
  (`api.github.com/repos/klementine-net/tiles/releases/latest`), at most once a day, and after
  an ask that failed again an hour later. The request names the client („Tiles“) and what it
  accepts, and the app adds nothing else: no version, no id, nothing about the person or their
  tiles. Node's own fetch adds what it adds to every request (which languages and encodings it
  takes, `sec-fetch-mode`, the connection's headers), and GitHub sees the address the request
  comes from, as any site does. It is the one request the app makes that
  nobody pressed a key for (`src/lib/server/update.ts`).
- **Who asks.** Only a server the desktop app started, which is a copy somebody downloaded. A
  checkout (`pnpm start`, `pnpm dev`) and a host answer `off` and ask nobody: a checkout is
  kept up to date with `git pull`, a host by whoever runs it. And the server asks only when one
  of its pages asks it (`/api/update`), which a page does when it loads and every six hours
  after, while the person lets it.
- **What the person sees.** With a newer version out, the rail's Settings key carries a small
  dot, and Settings, General says under the running version which version is out, with a key
  that copies the address of its download
  (`github.com/klementine-net/tiles/releases/latest`). It is copied, not opened: the window
  opens no address but the app's own, and a page of the app has no way to have the system open
  one. Where the clipboard refuses, the address stands there to
  be selected. When the running version is the newest, General says so; when the question got
  no answer, it says nothing.
- **Turning it off.** The last row of Settings, General („Look for new versions“, On and Off)
  is there only on a copy that looks. Off is kept on the device: no page asks the server then,
  so the server asks nobody.
- **Checked:** `tests/update.test.ts` holds the comparison of versions as numbers, the one ask
  a day, the hour after a failure, what the app hands to the request, and that a server the
  desktop app did not start asks nobody; GitHub's answer is handed in there. What Node puts on
  the wire was read once on a server on the same machine. `e2e/frame.e2e.ts` hands the
  server's answer to the page and checks the dot, the line, the copied address and that
  nothing is asked after Off. The built app, started from a checkout as one server with
  `TILES_APP` naming a stand-in program (the desktop app names itself there), asked GitHub once, answered `current` (0.0.3 was
  the latest release and the version it ran) and answered the next asks from what it kept;
  without `TILES_APP` it answered `off`. An installed app has not been run with this, and no
  release newer than the running one exists to be told about: the dot and the line have only
  been rendered by these tests.
- **Not built:** installing the new version from inside the app. The shell's framework has an
  updater that downloads a signed update and installs it (for a `.deb` it asks for the
  administrator's password). It needs a signing key of the project's own, kept safe for as
  long as installed copies are to be updated, and a release built with it.
