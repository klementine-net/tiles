# Slides

A deck is slides in an order, one record per slide (`slide`: its `text`, optional speaker
`notes`, an optional figure in `data`, a fractional `order`). A slide is written, not laid out:
its text is Markdown, and what is written picks the layout (`markdown.ts`): a heading alone is
a title slide, one quote a statement, a heading with points a content slide, and a figure
takes the room under the heading. `src/lib/kinds/slides/`.

- **Drawn once:** `slide.svelte` draws a slide at 1280 by 720 and scales it to the width it
  is given, so the stage, a thumbnail and the show are the same slide. It follows the viewer's
  appearance (light or dark) like every tile.
- **A figure** is a table, bars or a line over a table source (`src/lib/kinds/tables.ts`): rows
  the slide keeps, or a range of a sheet in the same workspace, followed live. It reads the
  table as a dashboard's card does and resolves its own states; a thumbnail shows the figure's
  glyph only, so a strip of slides does not follow a sheet each.
- **People:** the slides stand on the left (along the top on a phone), the one being worked on
  in the middle, under it its text, „Add a chart or table“ and its speaker notes; a line says
  when more is written than the slide holds. The current slide moves earlier or later, is
  duplicated or removed (with Undo). „Present“ shows the deck over the whole screen: arrows,
  Space and Page keys step, Home and End jump, Escape or the corner key ends it and the focus
  is back on „Present“. A slide can also be dragged to another place in the strip (the
  pointer's shortcut for the two arrow keys; `src/lib/kinds/reorder.svelte.ts`). Notes are not
  shown during the show (no presenter view yet), and two people writing in the same slide at
  once is last write wins. During the show the keyboard is the show's (the app's shortcuts
  rest), Enter and Space press the key that has the focus, and a deck emptied by someone else
  ends it. The slide being worked on is held by its id, so a slide put in front of it by
  someone else never moves what is being typed into another slide.
- **Markdown** (`markdown.ts`): a numbered point shows the number written in front of it (a
  list may start at 3; bullets under a point do not count). The reader looks ahead a bounded
  way (a link's text 1,000 characters, its address 2,100, links in links six deep), and the
  pairing of emphasis marks has a bound of work per slide, so 20,000 brackets, closers nobody
  opened or marks nested thousands deep are read in well under a tenth of a second (past the
  bound the marks left are the characters typed); tested in `tests/slides.test.ts`.
- **Too full:** a figure never gets less room than a chart needs; with more words than that
  the slide says it holds too much, instead of the chart lying over the words. A long line of
  code goes on in the next line.
- **Agents:** `slides_create` (`slides`, or a whole deck as `markdown`), `slides_read` (also as
  Markdown), `slides_edit` (`remove`, `update`, `add` with `after`, `order`; `baseRev`).
- **File:** `<title>.slides.md`: a Markdown deck that opens anywhere, slides apart by `---`,
  notes and a figure as comments. Import takes it by its ending (a longer ending is asked
  first, so it is a deck before „.md“ is a document).
- **Print or save as PDF** (Download): every slide a page of its own at the slide's size, in
  light whatever the screen shows, through the browser's print dialog. The slides are drawn
  once more in a layer under `<body>` while it prints, and the app's face travels as data
  (`src/lib/inline-fonts.ts`): in headless Chrome a face that is fetched was missing from the
  print layout. Checked as a PDF from headless Chrome (7 slides, 7 pages, the face embedded);
  not checked in a real print dialog, nor in Firefox or Safari.
- **Search** finds a deck by the words on its slides and in its notes.
- **Limits:** 500 slides; 20,000 characters a slide.
