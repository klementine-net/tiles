# The look and the screens' shape

How Tiles looks and how its screens are laid out: where the design system's parts come from,
the rail and the slim footer, what stands on a screen and where, Klementine's face, the icon,
and how what a screen offers reaches ⌘K.

## The look

The design system is klementine.ui (v3): the theme at `src/lib/klementine/theme.css` and the
components under `src/lib/registry/ui/`, installed with the shadcn-svelte CLI from the design
system's registry and committed here. They are not edited in this repository. The app imports
the components as `#lib/registry/ui/<part>`.

- **Only what the app uses is here:** 37 of the design system's parts, each a folder of its
  own, and nothing of it comes from a package.
- **Updating it:** the design system's own repository is not public, so the maintainers update
  it: after a change there, they install the part again from its registry.
- **Flat:** a button is a fill with a fine line around it, a field the recess fill with a fine
  line inside it, and neither is lit or casts a shadow; only what floats over the page does (a
  menu, a dialog, a toast, a field docked over a list). A button and a field are 44px tall at
  the default size and 36px at the small one, so the two stand as one row at either; the
  smallest button is 28px. Text to take elsewhere (a command, a prompt) lies on the same recess
  as a field, without the line: the deeper ground is for a track alone.

`src/app.css` imports Tailwind, the theme, `@klementine/svelte-draw`'s stylesheet and the
fonts, served from the app's own address (Instrument Sans and JetBrains Mono from `@fontsource`:
no request to Google); `src/app.html` applies the saved appearance before first paint.

The chrome is a rail, a slim footer and columns that scroll themselves. The rail
(`src/routes/_lib/components/rail.svelte`) is 216px wide by default; its edge sets 184 to 360px
and ⌘\ hides it, both kept per device (`src/routes/_lib/rail.svelte.ts`). It holds the wordmark,
the workspace, Search (⌘K), Home and Settings, then the person's pinned tiles and the
workspace's projects and tiles scrolling by themselves, the Trash, and the account initial and
the appearance key at the foot. A tile's row there has the tile menu (a right-click, or its ⋯
key: always there on the open tile, on the others while pointed at or focused), a double
click renames it, and a name too long for the rail is whole in a hint. The footer and a document's paper are described under
[The screens' shape](#the-screens-shape). Generic shell pieces (appearance, page change,
shortcuts and the `?` sheet) are in `src/lib/shell/`. Language and Sign out live in Settings.
Orange is Klementine's alone.

## The screens' shape

In the desktop window and in a browser alike: nothing stands at a screen's top but the screen
itself, and what is said about it as a whole stands under it.

- **A list screen** (Home, a project, the Trash) begins with one centred heading
  (`src/routes/_lib/components/page-title.svelte`). Home greets (a line that follows the
  time of day on the person's own clock, the same all day: `src/lib/greeting.ts`, twelve
  lines per language). A line may be said in two beats, a set-up and its turn: its message
  carries a line break (`\n`) where the second begins, and each language sets its own. The
  greeting's room is two lines high whatever the day's line, so nothing under it moves when
  the line arrives or changes. A project and the Trash say their name. Then the lists.
- **A tile's screen** begins with the tile. Above it stand at most the kind's own tools, flat
  on the view's ground and always there: a document's formats (`document/format-bar.svelte`:
  block type, bold, italic, strikethrough, code, a link, the three lists, a comment; no bar
  floats over the selection), a sheet's tools (no capsule around them), a board's
  tools (`board/tool-bar.svelte`: the tools, undo and redo, the look of what is selected
  behind one „Style“ key, the zoom at the row's end; nothing floats over the canvas), a
  deck's tools (`slides/tool-bar.svelte`: the slide's writing tools, then what is done with
  the slide, and at the row's end, apart and always in view, „Present“, the row's one filled
  key: what a screen is for stands with its tools, not in the footer).
  A dashboard and a page have nothing there: an agent fills them, so they have no tools of
  their own (an empty one has the key that copies the prompt for the agent instead,
  `src/lib/components/ask-agent.svelte`).
- **The slim footer** (`src/lib/components/bar.svelte`, 28px; 40px on a phone) is the
  window's quiet line about the thing that is open, on every screen but Home: where the screen
  sits (the trail Home › folder) and its name, its state (one quiet line), who else is here,
  and its keys. A tile's keys are the panel beside it and nothing else: Comments, Version
  history and Info (`panel-keys.svelte`); everything else done with a tile is in the tile
  menu, which a right-click on its name in the footer opens (a double click renames it). A
  folder has its menu there, the Trash „Empty trash“. Everything in it is one type size, the
  smallest; the name is told by its ink and weight, and so is a state that needs attention.
  Its keys are glyphs without a shape, each with its name as a hint; none is filled, and a key
  with no glyph anyone would know („Empty trash“) stays a word. What a screen is for and a
  kind's own keys (a deck's „Present“) are not in it: they stand at the top. On a phone the trail folds into a back caret. A missing or broken screen's footer
  shows only the way back.
- **A document's paper** is the view's own ground: no card, no edge. It reads down in a column
  46.5rem wide, the thread column stands to its right, and a comment's passage is marked in the
  butter wash ([documents.md](documents.md)).
- **An empty tile** says something only where it must. A sheet's grid, a board's canvas and a
  document's paper are surfaces a person fills, so they show themselves empty, with no words
  over them. A dashboard and a page are filled by an agent, and a kanban without a column has
  no surface yet: there the tile says what it is for, in the middle of the view, and has one
  key that copies the prompt for an agent (`src/lib/components/ask-agent.svelte`). The prompt
  names the tile by its id, which is on the screen only when the browser refuses the
  clipboard. Its words keep 32rem, a reader's measure for three sentences; the design
  system's Empty part keeps 20rem, the measure of one. A deck without a slide says so and
  offers the first one, with the key that copies the prompt beside it.
- **The rail hidden** (⌘\ in a browser): the key that shows it sits at the top left, in the
  line of a tile's tools, which leave room for it; a tile without tools keeps a row free for
  it.

The board's row is this app's own, on the design system's Toolbar: `@klementine/svelte-draw`
brings the canvas and no controls. The row is given to the engine's `Canvas` as its child, so
the keys pressed on it still reach the canvas and the style panel finds the engine's colours;
`board/view.svelte` lays the canvas's root out in two rows (the one place that styles the
engine's classes; `e2e/shape.e2e.ts` holds it).

## What moves

Little does, and only to answer a question the eye has.

- **A list other people and agents change** (the tiles on Home, in a project and in the Trash, the
  rail's pins and projects, a dashboard's cards, a deck's strip): what arrives rises into its
  place, what leaves fades, the others glide to where they belong now (`src/lib/list-motion.ts`,
  220 ms, transforms only).
- **A chart that follows a sheet** takes its bars and lines to their new values, and a number
  comes out of a short blur, so a change made elsewhere is seen. A window being resized drags
  nothing along (`src/lib/charts/marks-move.svelte.ts`). WebKit (the
  desktop app on Linux and on a Mac) does not animate a path, so the marks should simply be in
  their new place there; not checked yet.
- **Someone who comes into a tile:** their face in the bar fades in.
- **A comment** stands beside its passage from its first frame on; the ones around it slide aside.
- **A dropped tab** glides from the pointer into its place; **the panel beside a tile** (Info,
  History) comes in from its own side when it is opened there.
- **What a key does is there at once**, never animated: `data-modality` on the page says which
  was used last (`src/lib/focus-modality.ts`). With reduced motion nothing travels.

## Klementine's face

Tiles is a Klementine product, and her face is its mark: her orange circle with two ink eyes
and a small smile (`src/lib/components/klementine-face.svelte`). It stands on Home, before
the greeting: its place is held from the start and she shows with the line, so neither
shifts the other, and the line's beats begin at her. At a phone's width she stands above the
line, which is centred there and a step smaller, so every line fits in two. It is the only
orange in the app and says nothing to a screen reader. The icon carries her too (below).

## The icon

Four tiles set square; the top right one is Klementine's, in her orange, with her face from
48 px up. Two drawings are the source, in `src-tauri/icons/`: `icon.svg` from 48 px up, and
`icon-small.svg` for 16 to 32 px, drawn on a 16-pixel grid (her tile is plain orange there:
a face that small cannot be seen).

```sh
node scripts/icons.mjs   # Chrome draws every size straight from the vector
```

It writes the PNGs a Linux package installs into the icon theme (16 to 512 px), `icon.ico`
for Windows (16, 24, 32, 48, 64 and 256 px), `icon.icns` for macOS (16 to 512 px, each also
for sharp screens) and `static/favicon.svg`. `tauri.conf.json` lists them; the first PNG
there is the window's own icon on Linux. Where a system takes the icon from differs: on
Windows it is a resource inside the program itself, on a Mac the program brings its
`.icns`, and on Linux a dock shows it through the launcher entry a package installs, so a
window started from this checkout has none there (GNOME on Wayland). Both made files were
read back with a second reader and match their PNGs size for size; no Windows or macOS
build has been made with them yet.

## What a screen offers, in its bar and in ⌘K

What can be done with the thing a screen shows is said in two places, from one source: on the
screen (a kind's own keys at its top, the keys in its footer, its menu) and in ⌘K, where it
stands first, under the thing's name: a tile's own keys, then the panel's, then its menu.

- **The source** is `src/lib/screen-actions.svelte.ts`: a part of a screen offers its actions
  for as long as it is on the screen (`offerActions`), and ⌘K lists what is offered. So ⌘K
  shows exactly what the screen shows, with the same rests (an Export way that is off until
  there is something to export, no „Empty trash“ in an empty Trash). Home offers nothing.
- **A kind's own keys** are `src/lib/live/tile-action.svelte`: one part per action, put into
  the frame's `actions`, a flat row at the top, by a kind with no row of tools of its own
  (none has one now); it draws the key and offers the action. The footer's key for sharing by link is one too. With `ways` the key opens a menu of them. A key that stands with a
  kind's own tools (a deck's „Present“) is offered by the kind's view with `offerActions`.
- **A tile's menu, the panel's keys, a project's menu, the Trash's „Empty trash“** offer
  theirs with `offerActions`. A tile's menu on a row or a tab offers nothing (`offered` is set
  for its name in the footer of its own page only).
- **In ⌘K** an action with several ways (a sheet's Export, „Move to“) narrows
  the list to them: the field then says the action's name, and one Backspace goes back to
  the whole list (the hint row names that key while the list is narrowed).
  Typed, a way is found by its own words („csv“ finds „Export: CSV, values only“), except
  where the ways are the person's own names: a project's name finds the project, never „Move
  to“ it. How the rows are made is plain code in `src/lib/screen-actions.ts`
  (`tests/screen-actions.test.ts`).
- `e2e/actions.e2e.ts` reads each kind's screen as a person sees it (its own keys at the top,
  the footer's keys, the menu from a right-click on its name) and compares it with ⌘K's rows,
  so a key added some other way fails there.
