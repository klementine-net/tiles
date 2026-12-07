# Pictures

Documents, slides and boards show pictures. A picture is kept once, apart from the tiles that show it,
and a tile carries a reference to it. `src/lib/pictures/`, `convex/pictures.ts`.

- **The reference** (`ref.ts`) is the same in every kind: `picture:<id>-<width>x<height>`. The size is in
  it, so a screen leaves the right room before the picture has arrived; and because it is spelled one
  way, it is found in any record's JSON without knowing the kind.
- **Adding one:** „Add picture“ (a key in a document's and a board's tools, under a slide's text), a paste,
  a drop, and `/` in a document. The browser makes it ready (`prepare.ts`): 2,000 pixels at most on the
  longer side, and written anew, which leaves out where a photo was taken. A drawing (SVG) and a GIF stay
  as they are.
- **What is taken** is told by the bytes, never by a name (`bytes.ts`): PNG, JPEG, WebP, GIF, SVG, 5 MB at
  most. A JPEG loses what cameras and programs write beside the picture also when an agent sends it; how
  it is turned stays.
- **Where it is:** the file in Convex's file storage (for the one server: `storage/` in its data folder), a
  row in `pictures`. `GET /pictures/<id>` (`src/routes/pictures`) hands it to members of its workspace,
  with a policy that lets an SVG opened by itself load and run nothing.
- **How long:** `pictureUses` says which tile names which picture. The two functions that write records
  note it (`convex/lib/pictures.ts`), so every way in is covered: typing, a paste from another tile, an
  import, a copy, an agent, a version that is put back. A tile's history keeps every version, so a use
  ends only when the tile is deleted for good. A picture no tile names is deleted a day later
  (`pictures.sweep`), also one that was added and never placed.
- **In a file** the pictures come along. Markdown holds them at its end as link definitions
  (`[picture-1]: data:image/webp;base64,…`, `markdown.ts`), so the text stays readable and other programs
  show them; a board's file is the drawing library's own document. Opened again, they are pictures of their
  own. Markdown with `data:` pictures from elsewhere is taken too.
- **An address elsewhere** (`![](https://…)`) is not loaded, as before: every viewer would be shown to that
  host. In a document it is a link.
- **In a shared copy** they are in the copy, for someone who cannot reach this Tiles: only the tile's own
  ones, within the copy's 5 MB ([sharing.md](sharing.md)).
- **Agents:** `picture_add` takes a drawing as `svg`, a small file as `data`, or nothing: then it answers an
  address for one file, good for ten minutes, with the `curl` command (an agent's shell does not know its
  token). `picture_read` shows one. Pictures written into Markdown or a board's file are kept by
  themselves.

In each kind: a document's picture is a block whose text is its caption
(`src/lib/kinds/document/picture-node.ts`); on a slide it picks the layout, beside the words, under a lone
heading or alone (`src/lib/kinds/slides/markdown.ts`); on a board it is the drawing library's own image
([boards.md](boards.md)).

- **Checked:** `tests/pictures.test.ts`, `convex/pictures.test.ts` (who may see one, and that each way of
  naming one keeps it through every clean-up), `e2e/pictures.e2e.ts` in Chrome; a file of 5 MB, and a
  restart of the one server.
- **Not built:** cropping, a width of one's own in a document, a library of a workspace's pictures,
  pictures in sheets, dashboards, kanbans and pages (a page brings its own as `data:`), video. A WebP or PNG an
  agent sends keeps what is written beside the picture.
- **Not tried:** Firefox and Safari, a phone's camera, the desktop window's browser.
