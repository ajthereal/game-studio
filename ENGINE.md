# Mini-engine — Spec

The mini-engine turns everything Jayden designed in the Studio into one finished game that plays in the browser. It is part of the Studio (same app, same rules as SPEC.md: plain HTML/CSS/JS, Phaser 3 for the game, English UI, never fail silently, touch-first, append-only data, no secrets in the repo, no AI features). Feature list and status: `content/roadmap.json` (track E).
Approved mockup (5 Dec 2026): https://claude.ai/artifact/3Z1yy9YLsZmMj1197gyV3z — World map and Build & Play, in the Studio's paper/ink/vermilion look.

## E1 — World map and Build & Play (build 0.1)

### Data (answers tab, ids with `:`; latest row per id wins; draft autosave ~3 s like other tools)
- Rooms are the existing levels (`level:<uid>`). A room's map data is NOT written into level rows; it lives in the world row.
- `world:current` value:
  `{rooms:{<levelUid>:{area, x, y}}, areas:[{id, name}], links:[{a:{room, exit}, b:{room, exit}}], startRoom}`
  - `exit` = the Exit tile's position `"col,row"` (0-based) in that room. A link connects two exits, both ways.
  - A room is "placed" when it has an entry in `rooms`. Unplaced levels show in the "Not placed yet" sidebar.
  - Default areas on first open: Tutorial, Varr camp, Vine forest, Vines rest (from his answers); he can add, rename and delete areas (a room in a deleted area becomes "No area").
- `game:settings` value: `{title, coverSketchId, openingLieSeconds}`. First open defaults: title from `final-title` (else `title`), cover from the `cover` answer's sketch, openingLieSeconds 3 (from his `opening` answer).
- Builds: `build:<version>` value `{version, notes, status:"requested"|"live", parts, url?}` plus `buildpart:<version>:<i>` rows holding the snapshot JSON split into chunks of at most 40,000 characters (a Sheets cell holds 50,000). Version numbers go 0.1, 0.2, … (next = highest + 0.1).
- Snapshot (what a build contains): `{format:1, version, notes, createdTs, settings, world, rooms:{<uid>: level value}, tuning:<tuning:current values>, cover:{fileId}}`. Only rooms that are placed AND locked go into a published build; links to rooms left out are dropped.

### World map screen (`#/world`; Home tile "World map", unlocked from M2 current onward; also a "Mini-engine" group on Home with World map, Game settings, Build & Play)
- Layout as the mockup: top tabs (World map · Rooms → the level list · Game settings · Build & Play button), left "Not placed yet" list + "+ New room" (opens New level), centre map, right inspector.
- Map: dotted paper canvas, pan with one finger on empty space or two fingers, zoom − / +. Room cards (name, short facts: floors/size, beds, ants, boss if a room's name matches a boss card is NOT inferred — just counts of tiles; status Draft/Locked; ⚑ on the start room). Drag a room from the sidebar onto the map to place it; drag cards to move (snap to an 20 px grid). Area zones are drawn automatically as a dashed box around the rooms of each area, labelled with the area name. Door links are lines between the two cards (straight, ink, 3 px).
- Inspector for the selected room: name, Area picker, Make this the start (⚑), list of its exits — each named by where it is ("Left exit", "Right exit", "Top exit", "Bottom exit", or "Exit at column N" when ambiguous) with a "Leads to" picker: choose a room, then one of its exits (or "Not linked"). Setting a link sets both sides and removes any old link on either exit. "Open in room editor" and "Remove from map".
- Map checker panel (✓ / !, "Why?" lines like the other checkers): 1. A start room is chosen and it has a Start tile. 2. Every placed room can be reached from the start through links. 3. Exits that lead nowhere (list them; the game shows "This door doesn't lead anywhere yet"). 4. Placed rooms that are drafts ("Lock it to put it in a published build"). 5. Rooms with no exit at all (dead end) other than a boss room is fine — just list them as a note. Never blocks anything.

### Game settings screen (`#/game-settings`)
Title, cover (pick from Sketchbook, preview), opening: how long the hero lies down (0–6 s, step 0.5), start room (same as the map's ⚑). Autosave + Lock it in like other tools.

### Build & Play screen (`#/build`) — as the mockup
- Title-screen preview (title + cover thumbnail on ink), "Play whole game" (test play from the title screen using the LATEST rows: drafts included, marked "Test build" in a corner), "Play from a room…" (pick a placed room; starts there, no title screen).
- "What goes into build 0.N" card computed live: title and opening, list of rooms (locked + placed), tuning date, "Beds save the game on this device", and ! lines for drafts left out, exits that lead nowhere, and boss cards with no attacks named (as a heads-up).
- "What's new" text (players see it), "Publish build 0.N and get a link" (confirm). Publishing writes the snapshot rows; the build then shows "Waiting to go live" with the line "Claude puts it online, usually the same day." When a `build:<v>` row has status `live` and `url`, show the link with Copy and Open. Builds list shows all versions and their status.

### The game in game mode (`/game/index.html?game=1` for test play, `/play/?v=0.1` for a published build)
- Test play: the Studio writes the snapshot (drafts included) to localStorage `gs-game-live` and opens the game in game mode (in the Studio iframe, with Full screen like Play). Play from a room adds `&room=<uid>`.
- Published play: `/play/index.html` (new, public, no Studio, no secrets) loads `builds/<v>.json` (fetch, cache-busted) and runs the same game code. If the file is missing: "This build isn't online yet." `builds/index.json` lists published builds `[{version, notes, date}]`; `/play/` with no `v` opens the newest.
- Title screen: cover (Drive thumbnail URL from fileId) + title, New game / Continue (Continue only when a save exists). "What's new in <version>" small text under the buttons.
- New game: start room at its Start tile; the hero lies on the ground for openingLieSeconds (rotated, "Zz", no input), then stands up.
- Rooms play exactly like level mode (tiles, camera, spikes, beds, ants, rest). Touching a linked exit: short fade, load the linked room, hero appears on the linked exit one tile inward, facing into the room; that door is ignored until the hero has stepped off it. An unlinked exit shows a toast "This door doesn't lead anywhere yet" (no Level complete screen in game mode).
- Save: resting at or touching a bed saves {room, bed position} to localStorage (`gs-save-test` for test play, `gs-save-<version>` for published). Death: respawn at the saved bed, else the start room's Start. Continue loads the save.
- Pause button (top-right, ≥ 44 px): Resume, Restart from last bed, Back to title, and in test play "Back to Studio".
- Errors are caught and shown in plain words, like level mode.

### Publishing (Claude's job until a backend can write to GitHub)
When AJ or Jayden publishes: Claude reads the `build:<v>` and `buildpart:<v>:*` rows with the Google Sheets connector, joins the parts in number order (`buildpart:<v>:0`, `:1`, …; each value is raw text, not JSON), checks the JSON, writes `builds/<v>.json` and updates `builds/index.json`, commits, pushes, then appends `build:<v>` with status `live` and `url` = `https://ajthereal.github.io/game-studio/play/?v=<v>`. The snapshot holds no secrets (Drive file ids of sketches are fine; they are view-only links).

### Decisions made while building (E1)
- Routes: `#/world`, `#/game-settings`, `#/build`, `#/play/game` (test play from the title screen) and `#/play/game/<uid>` (Play from a room). Code: `js/world-model.js` (pure: exits, links, map checker, snapshot, parts, versions), `js/world.js` (the screens), `game/gamemode.js` (reads a snapshot), `play/index.html` + `play/play.js` (public player).
- Home: a "Mini-engine" heading with three tiles (World map, Game settings, Build & Play) under the tool tiles; locked tiles until M2 is current.
- Map: room cards are 180 × 112 px; zoom 50–120 %; "Show all" zooms out to fit every room (also on open). Areas are edited in an "Areas" dialog (rename, delete, add). A room dropped inside an area's box joins that area, else "No area".
- Tapping a room in "Not placed yet" selects it; the inspector then offers "Put it on the map" (to the right of the other rooms), so placing works without dragging. In portrait the list is a strip above the map and rooms are dragged down.
- Exit names: within 4 columns of the left/right edge → "Left exit" / "Right exit"; else top 2 rows → "Top exit"; bottom row → "Bottom exit"; else "Exit at column N". Two exits with the same name both become "Exit at column N" (plus ", row M" if still the same).
- "Leads to": picking a room links at once to its best door (the opposite side, not linked yet); the second picker changes the door. Only other rooms on the map that have an Exit are offered.
- Arriving through a door: Left exit → one column to the right, Right exit → one to the left; other exits go toward the middle of the room. The hero stands on that tile's floor, facing in.
- Map checker rule 5 (dead ends) is a note: it never shows "!", it lists the rooms. `world:current` rows are always `draft` (autosave only); Game settings has Lock it in.
- openingLieSeconds starts at 3: his `opening` answer has no number in it, so the spec's 3 is used.
- `buildpart` rows hold the raw chunk text, not JSON: wrapping it would escape every quote and could push a 40,000-character part past the 50,000-character cell. Cells are written as plain text, so nothing is read as a formula.
- Publish says why and stops when there are no locked rooms on the map, the start room is not locked, or What's new is empty. What's new is kept on the device until it is published.
- Test play writes the snapshot (all placed rooms, drafts included, plus `test: true`) every time `#/play/game` opens.
- Rooms change by restarting the game scene; health and the Aoe meter carry over through doors. A room with no Start tile starts at its first bed, else just inside its first exit.
- New game when a save exists asks "Start a new game? Your saved game is lost." first, then clears the save. Continue with a save from a room that is not in the build says so.
- Standing at a bed saves; "Game saved" shows only when the saved place changes. Restart from last bed gives full health.
- Play from a room shows "Tap to start" (iOS audio) instead of the title screen; with no save, death sends the hero back to that room's start spot.
- The player only fetches a build listed in `builds/index.json`, so a missing version shows "This build isn't online yet." without a failed request; an empty list shows "No build is online yet."
- Roadmap: E1.8 is named "… (Claude puts it online)", because the link only works after Claude's publishing step.

### Not in E1
Gates and powers (E4), inspector for objects (E2), Nults, shop and NPCs (E2), bosses that fight (E3), art (E5), menus beyond pause (E6).
