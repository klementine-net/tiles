# Pages

A page is a small app a team uses together: a poll, a checklist, a sign-up sheet. An agent (or
a person) writes its screen as one HTML document; what people change in it is kept as records
of the tile, so everyone with the page open sees it at once, it has a history, and it comes
back with Undo like any tile. An agent builds a collaborative app on the shared data layer; it
writes only the screen. `src/lib/kinds/page/`.

- **Records:** one `source` (the HTML, up to 180,000 characters) and `item`s, the page's data:
  a value of plain JSON under a `collection` and a `key` (names of up to 56 letters, digits,
  `_` or `-`; a value up to 20,000 characters; 4,000 items).
- **The frame** (`frame.ts`): the HTML runs in `<iframe sandbox="allow-scripts allow-forms">`
  written into the tile's page (`srcdoc`), so it has an origin that is nobody's: no cookies, no
  storage, no way into the app. Its document starts with a policy that lets nothing load from
  an address, then the stylesheet and the script that defines `tile`, then the page's HTML.
- **The bridge** (`bridge.ts`, `client.ts`): the page talks to its tile by `postMessage` only.
  `tile.data.on(collection, fn)`, `set`, `remove`, `get`, `list`, `all`, `tile.me` (the
  viewer's name and colour), `tile.key()`. The view listens to its own frame's window only,
  checks every request (shape, names, sizes) before it reads or changes anything, lets a page
  write 20 times a second (40 at once), and passes changes on as a person's changes, through
  the live sync and its limits.
- **The look** (`kit.ts`): a page starts with a stylesheet in the app's look (its font as data,
  its colours as they are right now, in light and dark), so plain headings, buttons, fields and
  tables look like Tiles without the author writing CSS; a change of appearance is told to
  the running page.
- **People:** an agent writes a page; a person uses it. An empty page says what a page is and
  has one key that copies the prompt for the agent. The prompt names the tile by its id, so the
  agent fills this one and makes no other; it is not on the screen unless the browser refuses
  the clipboard (`src/lib/components/ask-agent.svelte`). Tiles has no editor for
  a page's HTML: what is wanted changed is said to the agent (or in a comment), and Export
  gives the HTML alone for an editor of one's own.
- **Agents:** `page_create` (HTML and starting data; its description teaches the `tile` API
  and the stylesheet's classes), `page_read`, `page_edit` (`html`, `set`, `remove`; `baseRev`).
- **File:** `<title>.page.json` (`format: "tiles-page"`: the HTML and the data), or the
  HTML alone. Import opens both; an `.html` file becomes a page named after its `<title>`.
- **Shared by link** a page runs in a stricter frame, with what it kept at that moment
  ([sharing.md](sharing.md)).
- **Search** finds a page by the words on it and in what it keeps.

## What the frame holds and what it does not

Probed in headless Chrome 154 on 2026-11-25; a page's HTML is untrusted, since an agent can be
talked into writing anything:

- Holds: the page's script cannot reach the app around it, its cookies or its storage, and it
  can read nothing but its own items and the viewer's display name. No HTTP request it tries
  arrives anywhere: `e2e/kinds.e2e.ts` runs a hostile page against a second server that
  records every request (fetch, a picture, a beacon, a navigation) and none arrives. The app's
  own pages send `Content-Security-Policy: frame-src 'none'` (`src/hooks.server.ts`; the
  desktop window's own page, whose tabs are frames, allows frames of this app only), so
  another address never loads in the frame; the tile then says „This page tried to open
  another address“.
- Does not hold: Chrome's own network log shows that the browser still looks a host up and
  starts to connect to it, before it refuses the load, for a link that is followed, a nested
  frame with an address and `<link rel="prerender">`; and a WebRTC connection sends STUN
  packets to any server the script names. So a page's script can make a viewer's browser show
  its address and the time to a host the page names, and carry a little of the page's own
  data in the host names. Chrome ignores the `webrtc` policy directive, and nothing inside a
  frame that runs script can close the rest.
- Not measured: `location = …` by itself, Firefox, Safari.

So a team must not use pages on a real deployment before this is decided (an open decision):
accept it, let only people write a page's HTML, or make pages script-free (the screen as
markup, the behaviour from the tile).
