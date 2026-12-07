# Boards

A board is a whiteboard: shapes, pen, lines and arrows, text, sticky notes, pictures, frames.
`src/lib/kinds/board/`.

- **Engine:** `@klementine/svelte-draw` from npm. It brings the canvas and the engine and no
  controls. Code without Svelte (a kind's model, the server, Convex, a node test) imports the
  engine alone from `@klementine/svelte-draw/core`; only the board's Svelte files import the
  root. The board's controls are its own files in `src/lib/kinds/board/` on the design
  system's parts: the tool row (`tool-bar.svelte`), the style panel (`style-panel.svelte`,
  `style-row.svelte`, `swatch.svelte`), the zoom (`zoom-control.svelte`) and the right-click
  menu (`canvas-menu.svelte`, put around the canvas's surface in `view.svelte`); their words
  are this app's messages (`labels.ts`). The canvas takes its ground, ink, lines and typeface
  from the theme (`--kd-*`, set in `view.svelte`) and is told light or dark by the view, which
  follows the app's appearance.
- **What a board holds:** a board takes only the
  kinds named in `src/lib/kinds/board/plugins.ts` (shapes, pen, lines and arrows, text, sticky notes,
  images, frames, groups) and composes the engine's parts itself, so what the engine adds later
  (pages) comes in only once the server, the agent tools and the sync carry it.
- **Pictures** are the engine's own images: a shape, and a record of type `asset` for what it shows. The
  board gives the engine a store for files (`assets` in `view.svelte`): a file is kept as a picture
  ([pictures.md](pictures.md)), the asset holds its reference, and `resolve` says where it is shown from.
- **Agents:** `board_create`, `board_read`, `board_edit`. An agent writes plain shapes
  (`{ "type": "rectangle", "x", "y", "text", … }`, `src/lib/kinds/board/shapes.ts`) and the engine
  turns them into records on the server, so what an agent sends is always drawable.
- **File:** Export gives `<title>.board.json`: the engine's own document file (`version`,
  `records`) with `format` and `title` in front (`src/lib/kinds/board/format.ts`).
  `board_create` with `file` brings it back as it was; the engine's own `openFile` reads it
  too.
- **Others' pointers:** the engine draws them (`editor.peers`: an arrow with the name, an
  outline on what they picked); `peers.ts` feeds it from presence and glides each pointer to
  its new place over the 100 ms between updates (at once with reduced motion or without
  frames). This person's pointer and picks go out while the pointer is over the board and stop
  when it leaves. The engine's laser pointer is not among a board's tools.
- **Comments** on a shape, at a place of the board or on the whole board
  ([comments.md](comments.md)): after the tools' comment key the next press on the canvas says
  where the comment goes. Open threads show as a pin at the shape's corner or at the place
  (`pins.svelte`), at the same size at every zoom.
- **Not built:** pages.
