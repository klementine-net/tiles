# Kinds and the live layer

An artifact has a **kind**: a `document`, a `sheet`, a `board`, `slides`, a `dashboard` or a
`page`. Every kind is **live**: one thing that people and agents change in place, kept as
records.

## Kinds

A kind lives in its own folder, `src/lib/kinds/<kind>/`, and brings five things
(`src/lib/kinds/contract.ts`): its records, its operations (what an agent can do:
`tools.server.ts`), its projections (the read side of its tools, and its words for search:
`text.ts`), its view (`view.svelte`) and its file format (and how a file becomes a new one:
`open.ts`). It is named in the registries, one entry each, and nowhere else: `records.ts`
(what it stores; the schema's `artifactKind` and the data layer read it), `index.ts` (what
the frame needs: name, glyph, how one starts and is started from ⌘K, its screen), `files.ts`
(the files it opens as a new one), `tools.server.ts` (the agent door) and `text.ts`
(search), and `tables.ts` for a kind others read a table out of (today a sheet; see
[dashboards.md](dashboards.md)). The page `/a/[id]` finds the kind's screen there and loads
it on demand. `convex/kinds.test.ts` runs every kind in that list through the data layer, so
a new kind is checked there without a line of its own.

## The live layer (shared by every kind)

- **Data:** `artifacts.kind` is one of the kinds in `src/lib/kinds/records.ts`. A live
  artifact's content is rows in `records` (one per block, shape or cell, the record as JSON
  text, last write wins per record); `heads.rev` counts its changes. Rules in
  `convex/lib/live.ts`, the browser's side in `convex/live.ts`, the agent's in
  `convex/agent.ts` (`liveCreate`, `liveRead`, `liveWrite`).
  Which record types a kind keeps: `src/lib/kinds/records.ts`; any other type is refused
  (`record_invalid`), so a kind whose engine is a library lists every type that library
  writes. The counters (`rev`,
  `recordCount`, `changedBy`) sit in `heads`, one row per live artifact.
- **Browser:** `/a/[id]` picks the view by kind. `useLive` (`src/lib/live/use-live.svelte.ts`)
  reads the artifact whole once (`live.records`), then follows only what changes
  (`live.changes`: the records written after the `rev` the screen has, and the ids of those
  removed since; `src/lib/live/mirror.ts` keeps the screen's copy). A removed record leaves a
  marker in `removals` so screens learn it is gone; markers older than 5,000 revisions are
  cleaned up a few per write, and the head's `horizon` says up to where. A screen that far
  behind, or with more than 2,000 changes to take at once, reads the artifact whole again.
  Measured 2026-11-15 on a 200-paragraph document: one changed paragraph sends about 600 bytes
  to each open screen; the whole document is about 105 KB. The sync
  (`src/lib/live/sync.ts`) keeps the kind's store in step: it sends what the person changes,
  takes what arrives, holds a record that is still on its way.
- **Agents:** each kind has three tools, `<kind>_create`, `<kind>_read`, `<kind>_edit`
  (each kind's `tools.server.ts`, on `src/lib/server/live.ts`); a document's first is
  `document_write`, and it has `document_notes` besides (see [documents.md](documents.md)).
  An edit is worked out on the artifact as it is now. With `baseRev` (the `rev` of the agent's
  last read) it is refused (`changed_since_read`) when it would write over a record that
  changed since; it never touches records it did not name or imply. An agent and a person can
  work on one artifact at once. The refusal names what changed (a cell by its address, a card
  by its name, a block or a shape by its id) and tells the agent to read again and decide; a
  person can have their agents told something else instead, in Settings, Agents („When your
  agent’s edit clashes“: `account.setClash`, `agent.clashNote`), and those words go with the
  refusal (`changedSinceDetail`, `src/lib/live/conflict.ts`; `tests/clash.test.ts` holds both
  texts letter for letter, `e2e/clash.e2e.ts` the way from Settings to the refusal). Known limit: the check looks at records that are there
  (`src/lib/live/conflict.ts`). A record someone removed since the read (a cleared cell, a
  page's item taken away) has no revision any more, so an edit that writes it puts it back
  without a refusal. Cards and slides are named by id, so there such an edit answers
  `card_not_found` or `slide_not_found` instead.
- **Undo after leaving:** a toast's Undo outlives the screen it came from. `useLive().change`
  writes through the store while the screen is there and straight to the server once it is
  gone (after what the screen was still sending has landed), so „Removed · Undo“ pressed from
  Home still puts the card or slide back.
- **Limits:** 5000 records per artifact, 2000 per write (`LIMITS` in `src/lib/errors.ts`), both
  tried against the local backend. A change sends the other screens only what changed
  (above); a person's save on a 5,000-cell sheet was not measured with that.
- **Presence:** who else has the artifact open shows as faces in the bar of every kind
  (`src/lib/components/present-people.svelte`, up to three and a count). It runs on
  Convex's presence component (`@convex-dev/presence`, Apache-2.0, mounted in
  `convex/convex.config.ts`), wrapped by `convex/presence.ts` so the access check decides the
  room (the artifact) and the person (our user), never the client. A screen beats every 10
  seconds and counts as gone after 25 (`src/lib/live/presence.ts`); it leaves at once when the
  tab is hidden or closed (a beacon carries only the session's token) and comes back when it is
  shown. A person also says where they are, as one place (`presence.place`, the type `Place`):
  the block they are writing in (`at`, for the lease; cleared after five seconds without
  typing), their caret in a document, their pointer and picks on a board, their cell and range
  in a sheet. A screen sends its whole place at most every 100 ms, one send at a time, always
  ending with the latest, so a slow line never queues old places. The component keeps the
  place across a disconnect, so a person who comes back after being away starts with none
  (`presence.heartbeat` clears it; a second screen of someone already there keeps the first
  one's). The component's own React client is not used: `src/lib/live/presence.svelte.ts` is
  ours.
- **Colours:** every person in a room has a hue of their own, from the theme's person
  palette (klementine.ui: `--person-<hue>-ink` and `-wash`, five hues in `PERSON_HUES` order,
  measured for contrast in both themes; no orange, red or yellow). A person gets theirs when
  they arrive (`presence.heartbeat`, `pickHue` in `src/lib/live/presence.ts`: the hue their id
  asks for if nobody there has it, else the next free one; a sixth person repeats one) and
  keeps it while they are there, stored in
  `presenceHues`, so nobody changes colour when someone else comes or goes; every screen reads
  the same hue from `presence.list`. No backfill: someone who has no row yet shows the hue their
  id asks for until their next arrival. The hue fills their face in the bar (its wash, initials
  in its ink; faces overlap a little), and colours their caret line and name tab, the
  paragraph they hold, their pointer and pick outline on a board, and their cells in a sheet,
  and their comments there (`notes.list` gives each author their hue in that tile; the comment
  being written asks `presence.hue`): one person, one colour on a screen. Where no tile is in view
  (Settings), a person shows the hue their id asks for (`ownHue`). The account key in the rail
  stays the cream block. `convex/lib/hues.ts` holds the lookup.
