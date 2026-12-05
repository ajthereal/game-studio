# Game Studio — Spec

Jayden's game-design workspace, plus (from Phase 2) the game itself.
Jayden is the **Game Designer** (learning design: logic, structure, rules — not code).
AJ (Dad) is **Producer**. Claude is **PM and dev** (plans; code is written by Sonnet agents and checked by Claude).

Live: GitHub Pages from `main`, repo root. Used on iPad Safari (primary) and iPhone.

## Hard rules

- Plain HTML/CSS/JS. No build step, no framework, no npm runtime deps. Phaser 3 from cdnjs is allowed in Phase 2 for the game only.
- All UI text in English. Short, friendly, written for a kid who is smart. No "please", no "successfully", no exclamation spam.
- **No AI features in the Studio.** No generate/suggest buttons. The thinking must be Jayden's.
- Nothing secret in the repo (it is public). The Apps Script URL and token arrive in the shared link hash and are stored on the device.
- Every save shows a visible state: "Saving…", "Saved", or a plain error that says why ("Can't reach the Studio sheet. Check Wi-Fi. Your answer is kept on this iPad and will retry."). Never fail silently. Unsent writes queue in localStorage and retry on next load / every 30 s.
- Data is append-only. Never overwrite or delete rows. Reads take the latest row per id.
- Touch-first: tap targets ≥ 44 px, works in portrait and landscape on iPad, safe-area insets, no hover-only UI.
- Must not look AI-generated or templated (see Look).

## Connection

Shared link: `https://ajthereal.github.io/game-studio/#k=<token>&u=<url-encoded Apps Script /exec URL>`
On load: if hash has k and u, save to localStorage `gs-conn`, then strip the hash with history.replaceState.
No connection stored → a calm screen: "This Studio needs its secret link." with a "Paste your secret link" field and a Connect button (accepts the full link or the part after #; k present and u starting `https://script.google.com/`, else a plain inline error). Needed for the iPad home-screen app, which has separate storage and opens without the hash. Menu > "Copy Studio link" rebuilds the link from the stored k and u.
`?mock=1` → use a localStorage fake backend (same API shape) for testing. Mock mode shows a small "Test mode" tag.

## Who's here

First open on a device asks "Who's using this iPad?" → Jayden / Dad. Stored in localStorage `gs-who`. Changeable from a small menu.
Dad sees the same Studio plus: "Add a note" under answers, "Reply" on dev requests (status change), "Mark milestone done".

## Backend (apps-script/Code.gs)

Standalone Apps Script, web app, execute as owner, access Anyone. Constants at top: `TOKEN`, `SHEET_ID`, `FOLDER_ID` (placeholders in repo: `PASTE_TOKEN`, `PASTE_SHEET_ID`, `PASTE_FOLDER_ID`).
Tabs are created on demand with a header row.

- `GET ?k=TOKEN&action=all` → `{ok:true, data:{answers:[...], notes:[...], requests:[...], sketches:[...], milestones:[...]}}` each an array of row objects.
- `POST` body (sent as `text/plain` to avoid CORS preflight) JSON:
  - `{k, action:"append", tab, row}` → appends; server sets `ts` (ISO). Returns `{ok:true, row}`.
  - `{k, action:"upload", name, dataUrl}` → saves image into FOLDER_ID, sets sharing Anyone-with-link view, returns `{ok:true, fileId}`.
- Bad token → `{ok:false, error:"bad-token"}`. Any exception → `{ok:false, error:message}`. Use LockService for appends.
- Image display URL: `https://drive.google.com/thumbnail?id=<fileId>&sz=w1200`.

Tabs and columns:
- answers: `id, ts, who, questionId, value, status` (value = JSON string; status `draft` | `locked`). Latest row per questionId wins.
- notes: `id, ts, who, targetId, text` (who = `dad` | `claude`).
- requests: `id, ts, who, title, what, when, why, milestone, status, reply` (status `new` | `needs-info` | `planned` | `built` | `not-now`). Latest row per id wins.
- sketches: `id, ts, who, title, caption, fileId, milestone`.
- milestones: `id, ts, who, status` (`done`). Latest per id.

Claude reads/writes the same sheet through the Google Sheets connector (e.g. adds notes with who=claude, updates request status).

## Content (repo, JSON)

- `content/milestones.json` — M0–M7: id, name, skill (Identity, Game Feel, Teaching the Player, Enemies and Bosses, Economy, Progression, Playtesting, Launch), goal (1 line), weeks, tools unlocked, questionIds.
- `content/questions.json` — question bank. Each: `id, milestone, title, why` (why it matters, 1–2 sentences), `example` (from a real game, 1 sentence), `type`, plus type fields, `docSection` (where the locked answer goes in the Game Doc).
  Types: `text` (prompt, optional `frame` sentence starter like "___ is a ___ who wants ___ but ___"), `words` (n short fields), `choice` (options each with label + consequence; always followed by a required "Why did you pick this?" field; optional "My own idea" option), `rename` (rows: old name from the Meta AI doc → new name field + "Is this ours, not from another game?" checkbox per row), `sketch` (upload a drawing + caption, or pick one from the Sketchbook; linking saves the answer at once), `list` (add/remove items).
- `content/gdd-v5.json` — the original Meta AI doc (below), shown read-only in Game Doc as "Starting draft (v5)".

### M0 questions (Identity) — write these, in this order
1. `feel` — words(3): Three words for how the game should feel. Example: Hollow Knight feels lonely, mysterious, tough.
2. `title` — text: Working title of the game (can change later).
3. `hero-name` — text: Hero's name.
4. `hero-who` — text with frame: "___ is a ___ who wants ___, but ___."
5. `hero-sketch` — sketch: Draw your hero. Keep the straw hat and katana if you like — make the face and body your own.
6. `world` — text: Name of the hero's kingdom and the world.
7. `rename` — rename rows: Silk powers, Weaver (Dad's title), Silk Fly, Masks (health), Mask Shards, Silk Meter, Silk Heal, Silk Shots, Bone Village, Pilgrims, Moss Forest, Skarr Clan. Why: these names come from Hollow Knight / Silksong; a published game needs its own.
8. `health-start` — choice: Starting health 3 / 5 / 7 (consequences: harder & tense / balanced / forgiving).
9. `currency` — choice + own idea: What does the player collect to pay in the shop? (e.g. coins dropped by enemies / pieces of broken cages / threads). Consequence each.
10. `death` — choice + own: What happens when you die? (back to last save point, keep everything / back to save point, lose half your money / restart the area). Consequence each.
11. `save-point` — text: What does a save point look like in your world, and why is it there?
12. `shot-loop` — choice: Do Silk Shots fill the silk bar when they hit? Yes (warning: the player can shoot forever and never run out — the trade-off disappears) / No (shots spend silk, only sword hits earn it).
13. `hub-place` — choice: When does the player reach the village hub? After Area 1 (can buy health before the hard forest boss) / After Area 2 (as now).
14. `boss-silk` — text: Why can the Moss Beast Fly shoot silk? Write the story reason.
15. `ending` — choice + own: How does version 1 end? (beat the Fly and see the Skarr leader in the distance — cliffhanger / reach the village and rest — calm ending / own idea).
16. `parked` — list: Not in version 1 — park your extra ideas here (Area 4 etc.). Why: finished games happen when you say "later" to good ideas.

### M1 questions (Game Feel), in order
`jump`, `air-control`, `hit-feel` (frame), `got-hit`, `ant-warning` (frame), `heal-time`, `controls`, `first-30` (frame), `test-room` (sketch, `sketchTitle`). All docSection "Game feel". Wording is neutral about names ("the hero", "a Varr ant", "the silk bar").

M2–M7 have no questions yet (shown as locked milestones).

## Screens (Phase 1)

Single page, hash router. Persistent top bar: game title (from `title` answer, else "Untitled game") · "Game Designer: Jayden" · save-status dot.

1. **Home** — This week's mission card (current milestone, next unanswered question, "Continue" button), progress to launch (M0–M7 segments), skill badges (earned when milestone marked done), tool tiles: Design questions, Game doc, Sketchbook, Dev requests, Milestones; locked tiles: Tuning (unlocks M1), Play (M1), Level editor (M2), Boss cards (M3), Economy calculator (M4) — shown dimmed with "Unlocks at M1" etc.
2. **Design questions** — grouped by milestone; each shows status (Not started / Draft / Locked). Question page: title, "Why this matters", "Example", the input, auto-save on change (debounced) as draft, "Lock it in" button (confirms: "Locked answers go into the Game Doc. You can still change them later."). Locked answers can be reopened ("Change my answer" → new draft row; history kept). Below: notes from Dad / Claude. Dad can add a note. "Previous answers" toggle shows history.
3. **Game doc** — built live from locked answers, grouped by docSection: Feel, Title, Hero, World, Names, Rules (health, currency, death, save points, silk), Structure (hub, ending), Game feel (M1: jump, hits, healing, controls, test room), Story bits, Parked ideas. Unanswered sections show "Not decided yet". Below: collapsible "Starting draft (v5, written with Meta AI)" read-only.
4. **Sketchbook** — grid of uploaded drawings (from iPad camera/photos/files via `<input type=file accept="image/*">`); resize client-side to max 1600 px JPEG before upload. Title, caption, milestone. Tap to view large.
5. **Dev requests** — list with status chips; "New request" form: Title, What should happen?, When does it happen?, Why is it more fun?, milestone. Status "needs-info" shows the reply as a question and lets Jayden answer (new row same id). Dad can change status + reply.
6. **Milestones** — M0–M7: name, design skill, goal, weeks, checklist (questions done/locked), tools unlocked. Dad: "Mark done".

## Look

A designer's sketchbook, not a SaaS dashboard. Warm paper background, dark ink text, one accent: vermilion like a hanko seal (fits the samurai hero). Ink-line borders, slightly heavier than hairlines; cards like pinned index cards. A characterful display font for headings (Google Fonts) + a very readable body font. Generous spacing, large type for iPad. Light mode primarily; respect dark mode with an "ink-night" palette. No gradients, no glassmorphism, no emoji. Icons: simple inline SVG strokes. Subtle motion only (save tick, card press).

## Phase 2 — M1 Game Feel (building now)

Goal: Jayden tunes how the game FEELS by moving numbers, then plays to test his guess. Grey-box only: no art, story or names on screen beyond "Varr ant".

### Data (no Apps Script change — the deployed script only knows the 5 tabs)
Stored in the `answers` tab with special questionIds (latest row per questionId wins, as today):
- `tuning:current` — value JSON `{values:{...}, hypothesis:"I think this will make the game feel ___"}`, status `locked`. Written by Apply.
- `tuning:A`, `tuning:B` — saved presets `{values, label}`.
- `playtest:<uid>` — `{tuningTs, fun:1-5, hardest, change, wasRight:"yes"|"partly"|"no", why}`. One row per play session.
The question list, Game Doc and progress counters must ignore questionIds containing `:`.

### Unlocking
A milestone's tools unlock when that milestone becomes current (previous one marked done), not when it is done. So Tuning and Play open as soon as M0 is done.

### The game (`/game/index.html`, Phaser 3 from cdnjs, plain JS)
- Landscape, scales to fit iPad/iPhone (Phaser Scale FIT, ~960x540 logical). "Turn your iPad sideways" overlay in portrait. Tap-to-start screen (needed for iOS audio).
- One grey-box test room: floor, 2–3 platforms at different heights, one gap with a pit (falling = lose 1 health, respawn at last safe ground), a bed (save point / respawn), 2 Varr ants.
- Hero (simple shapes, a straw-hat triangle on top): run, variable-height jump (release early = lower), coyote time + jump buffer (small, fixed), sword slash forward, up (hold Up) and down (in the air only, hold Down; on the ground Down + Attack is a normal forward slash). A down-slash that hits a Varr ant is a normal hit AND bounces the hero up ("pogo", height from `pogoBounce`, once per slash, chainable), get hit (knockback + invincibility per tuning), health shown as 5 (tuning) small shapes top-left, silk bar right side ("Aoe meter" label) fills per hit, heal by holding Heal when bar is full (takes healTime, restores healAmount, cancelled by a hit if healInterruptible; hero can't move while healing).
- Heal in the air (`healInAir`, group Healing, default No). Yes: "you can heal in the air and float until the heal is done." No: "you must stand on the ground to heal." When Yes and a heal starts in the air, gravity is off and vertical speed is 0 (hover in place, no horizontal movement) for the whole healTime, then the heal completes as normal and gravity returns. A hit cancels heal and hover when healInterruptible (meter not spent, same as on the ground). healTime 0 = instant heal, no hover. Releasing Heal cancels it.
- Bed rest: standing at the bed (on the ground, not healing) shows a small "Up: Rest" prompt. Pressing Up (Up/W, gamepad up, touch Aim up) without attacking starts a ~1 s rest: hero can't move, "Zz" and a dimmed hero, then health goes to full (startHealth). It does not need or spend the Aoe meter. The bed stays the respawn point. A hit cancels the rest (no health). No rest and no prompt within 1 s of an ant hit. The rest starts ~0.1 s after Up is pressed so Up + Attack still gives the up-slash.
- Varr ant: patrols; when hero is near it shows a tell (crouch + flash) for antTellTime, then lunges; HP antHP; flashes and is knocked back when hit; respawns after 5 s so testing never runs out.
- Juice per tuning: hit-pause (freeze ms), screen shake, white flash on hit, small particles, simple WebAudio synth blips for slash/hit/hurt/heal/jump (mute toggle).
- Death (health 0): fade, respawn at bed with full health (no currency yet).
- Controls, all at once: keyboard (arrows/WASD, Down/S aims down, Z/J jump, X/K attack, C/L heal), gamepad (Phaser gamepad: A jump, X attack, Y or LB heal, stick/dpad move, dpad-down or stick down aims down), on-screen touch buttons (left/right bottom-left; Jump, Attack, Heal, Aim up bottom-right, Aim down just left of Attack, all >= 56 px, hold-to-aim; big, semi-transparent; multi-touch; hidden when a gamepad or key is used, shown again on touch).
- Reads tuning from localStorage `gs-tuning-live` (written by the Studio before opening). Falls back to defaults. Small "Back to Studio" button top-right and "Done playing" which returns to the Studio's after-play screen.
- Never crashes silently: catch errors, show "Something broke in the game: <message>. Go back to the Studio and tell Dad."

### Tuning values (defaults, safe min–max, step) and plain-words meaning shown under each slider
runSpeed 220 (120–340), jumpHeight 3.5 tiles (2–6, 0.5), fallSpeed/gravity "floatiness" 1.0 (0.6–1.6), airControl 80% (0–100), attackCooldown 0.3 s (0.15–0.6), hitPause 60 ms (0–150), screenShake 3 (0–10), enemyKnockback 3 (0–8), heroKnockback 4 (0–8), invincibility 1.0 s (0.3–2), startHealth 5 (3–7, from his M0 answer), pogoBounce 2.5 tiles (1–5, 0.5; old saves without it use the default), hitsToFill 10 (5–20), healTime 1.0 s (0–2.5, 0.25), healAmount 3 (1–3), healInAir no (Yes/No; old saves use the default), healInterruptible yes, antSpeed 70 (30–160), antHP 3 (1–6), antTell 0.6 s (0.2–1.5).
Meaning examples: "10 hits ≈ about 3 ants to fill the Aoe meter", "Jump 3.5 tiles ≈ a bit taller than a door". Group sliders: Moving, Jumping, Fighting, Getting hurt, Healing, Varr ant.

### Studio screens
- **Tuning**: grouped sliders, live meaning text, buttons: Save as A, Save as B, Load A/B, Reset to default, Reset to last applied. Unsaved changes are kept on the device.
- **Apply my changes** (on Tuning and Play): asks "I think this will make the game feel ___" (required), writes `tuning:current`, writes `gs-tuning-live`, opens Play.
- **Play**: the game full-width in an iframe (same origin) with a "Full screen" option that opens `/game/` directly. Shows the current hypothesis above the game.
- **After play** (from "Done playing" or a button on Play): "Was I right?" yes/partly/no + why, fun 1–5 (big tappable), "What was hardest?", "What would you change?" → `playtest:<uid>`. Then shows a short history list of past playtests with their hypothesis.
- Home: mission card for M1 points to the next unanswered M1 question, or to "Play and tune" when all locked.
- Dad sees the same; notes work on playtests too (targetId = `playtest:<uid>`).

## Phase 3 — M2 Level editor (building now)

Goal: Jayden builds the tutorial fortress himself from tiles, checks it against design rules, and plays it in the real game with his own tuning. He has a 2-floor sketch of it (`tut-map`).

### Data (no Apps Script change)
In the `answers` tab, special questionIds (latest row per id wins; ignored by question list, Game Doc counters, as all ids with `:`):
- `level:<uid>` — value JSON `{name, w, h, rows:[string,...], sketchId?}`, status `draft` (auto-save, debounced ~3 s after the last edit, and on leaving the screen) or `locked` ("Lock it in"). `rows` is h strings of w chars, top to bottom.
- Tile chars: `.` empty, `#` ground (solid), `=` platform (jump up through it, stand on it), `^` spikes, `B` bed, `a` Varr ant, `S` start (exactly one), `E` exit.
- A level deleted by Jayden = new row with `{...,deleted:true}`; hidden in the list, never removed from the sheet.
- Playtests of a level reuse `playtest:<uid>` with extra `levelId`.

### Level editor screen (tool "Level editor", unlocks when M2 is current)
- List of levels (name, size, Draft/Locked, last edited) + "New level" (asks name, default "Tutorial fortress", size default 60 wide × 17 tall; w 30–150, h 12–34). New levels start with a ground row at the bottom.
- Editor: the grid, a tile palette (the 6 tiles: Ground, Platform, Spikes, Bed, Varr ant, Exit — plus Start and Eraser), each a ≥ 48 px button with a simple drawn icon and its name. Tap or drag a finger to paint (pointer events, one finger paints; two-finger pan/scroll still works — or a Paint / Move toggle if simpler and reliable on iPad Safari). Placing Start removes the old Start. Zoom − / + buttons. Undo and Redo (at least 50 steps). Fill-a-row is not needed.
- "Trace my sketch": pick a sketch from the Sketchbook (default his `tut-map` answer sketch); shown behind the grid with an opacity slider and a show/hide toggle, stretched to the level size. Stored as `sketchId`.
- Rename, resize (keeps tiles, crops or adds empty from the right/top), delete (confirm).
- Save state uses the same save dot and messages as the rest of the Studio. "Lock it in" like questions. Dad can add notes (targetId = `level:<uid>`), shown under the editor.
- **Rule checker** panel (always visible, updates live, never blocks saving or playing). Each rule is a line with ✓ / ! and a short reason a kid understands. Rules:
  1. One Start. 2. At least one Exit. 3. Exit can be reached from Start (rough check using his tuning: jump rise = floor(jumpHeight) tiles, horizontal jump reach ≈ 4 tiles, falls any height; platforms can be jumped through from below; spikes are not safe to stand on). If not: "The player can't reach the Exit from the Start. Look near column N." (the farthest reachable column). 4. Bed count vs his `tut-beds` answer ("You planned 1 bed, this level has 2."). 5. First Varr ant (closest to Start along the path) stands on flat ground with at least 3 free tiles on each side ("room to learn how to hit it", from his `first-ant` answer). 6. No spikes within 3 tiles of the Start ("the player should learn to move before anything can hurt them"). 7. Every Varr ant stands on ground or a platform. 8. Nothing important is unreachable (beds/ants that the player can never get to: list them).
  Each rule has a small "Why?" that expands one design sentence. No AI, no auto-fix buttons.
- "Play this level": writes `gs-level-live` (the level JSON + id) and `gs-tuning-live` (his current applied tuning), opens Play with the game in level mode. Playing a draft is fine.

### Game in level mode (`/game/index.html?level=1`)
- Reads `gs-level-live`; if missing or broken, plain message and a Back button. 32 px tiles; the world is the level size; camera follows the hero with bounds (deadzone, light lerp). Background/UI stays grey-box.
- Ground = solid; Platform = one-way (land from above, jump up through, Down+Jump drops through is not needed); Spikes = lose 1 health, short knockback, respawn at last safe ground; falling out of the bottom = same. Bed = same bed and rest as the test room, and touching/resting at it sets the respawn point. Varr ant = same ant as the test room, patrolling on its own ground or platform without walking off edges or into spikes. Start = hero spawn and first respawn point. Exit = a door; touching it shows "Level complete" with time and number of deaths, then "Play again" / "Done playing" (to the after-play screen, playtest saved with levelId).
- Death (health 0): respawn at last bed (else Start), full health.
- The test room (no `?level`) keeps working exactly as now.

### Decisions made while building (Phase 3)
- Routes: `#/levels` (list), `#/levels/<uid>` (editor), `#/play/level/<uid>`, `#/afterplay/level/<uid>`.
- Playtests of a level store `levelId: "level:<uid>"` and `levelName`.
- Rule 3 "reach about 4 tiles" means a jump crosses a gap about 4 tiles wide (lands up to 5 tiles from the edge tile). The hero counts as 2 tiles tall (needs headroom).
- In level mode jump height and pogo bounce count in 32 px level tiles, so the Rule checker and the game agree. The test room keeps its 40 px tiles.
- A locked level shows "Change this level" (like "Change my answer"); painting after that saves a draft. Rename and the trace sketch keep the current status.
- Editor uses one finger to paint, two fingers to move around, plus a Move tool. Columns are numbered from 1.

## Phase 4 — M3 Boss cards and M4 Economy calculator (building now)

Both are design tools, not playable features: Jayden plans with numbers and a checker shows what his numbers mean. No auto-fix, no suggestions. Jayden had locked all M0–M7 questions by 5 Dec 2026; both tools start from those answers.
Tools unlock as before (when their milestone is current). Data in the `answers` tab with ids containing `:` (latest row per id wins; draft autosave ~3 s debounce; "Lock it in"; Dad notes with targetId = the id; history kept). Both add a short section to the Game Doc from locked rows ("Bosses", "Economy").

### Boss cards (tool "Boss cards", route `#/bosses`)
- `boss:<uid>` value `{name, arenaSketchId, hp, reward, phases:[{startsAt (% of boss health left, first phase 100), note, attacks:[{name, tell (what the player sees/hears), tellTime s, damage (health), punish s (time the player can hit back after), dodge (how to avoid it)}]}], deleted?}`.
- First open with no cards: create two from his answers (only his own words, numbers left at simple defaults tellTime 0.6, damage 1, punish 1.0, hp 30): "Fallen general" (boss1-name; phases count from boss1-phases: three → 3 phases at 100/66/33; arena = boss1-arena sketch; reward from boss1-reward) and a forest boss named "Forest fly" with attacks from boss2-attacks split on commas ("Fly swoop", "web kunais") and 1 phase. Jayden can rename everything.
- Card view: looks like a pinned trading card — name, arena sketch thumbnail (pick from Sketchbook), health, reward, phase tabs. Each phase: attack rows (fields above), add/remove/reorder attacks (up/down buttons), add/remove phases.
- Pattern strip per phase: a horizontal timeline of the attacks in order, each block split into tell (light hatched), attack (vermilion), punish (ink outline) with widths by seconds, labelled. Loops visually.
- **Fair-fight checker** (live, ✓/!, "Why?" lines), using his tuning (`tuning:current`: startHealth, attackCooldown) and his answers:
  1. Every attack has a tell. 2. Every tell is at least 0.3 s ("faster than people can react"); compare to his Varr ant tell (ant-warning answer / antTell). 3. Every attack has a punish window > 0 (his boss1-attacks rule: "warning, then attack, then punish window"). 4. Hits to lose: per phase, "the player can take N of these before dying" (startHealth / max damage); ! if a single attack takes ≥ half the health. 5. Each phase after the first changes something (new attack, or a shorter tell, or more damage) — else "phase N plays the same as phase N-1". 6. Fight length estimate: hits needed = hp; hits per punish window ≈ floor(punish / attackCooldown), at least 1; cycle time = sum over attacks of (tellTime + 0.4 + punish); estimate = hits needed ÷ hits per cycle × cycle time, shown as "about M min S s" with a note (✓ 1–4 min, ! shorter "over before the player learns it", ! longer "players get tired"). 7. His fairness goal is shown as a reminder line: "When players lose, they should think: <boss1-fair>". Each ! rule names the attack/phase.

### Economy calculator (tool "Economy calculator", route `#/economy`)
- `economy:current` value `{sources:[{name, nults, perMinute}], areas:[{name, minutes}], shopAfter (area index), items:[{name, price, buyOrder}], deathsPerArea, recoverChance %}`; plus presets `economy:A` / `economy:B` like tuning.
- First open: build from his answers — sources from nult-sources ("Defeated enemies drop nults": 5 nults × 4 per minute; "In chest": 50 nults × 0.2 per minute), areas Tutorial 5 min (tut-length), Area 1 10 min, Area 2 10 min, Area 3 10 min; shopAfter = after Area 2 (hub-place / hub-revisit after-2); items: Health upgrade 300 (health-price) + each shop-items entry with its number parsed from the text (Protection amulet 120, Map 70, Compass 120); deathsPerArea 1, recoverChance 70 (death-revisit: dropped Nults in a web circle you hit to get back). All editable with steppers/sliders sized for touch.
- Results (live):
  - Nults per minute, and "a Health upgrade takes about N minutes" vs his own answer ("You planned about 10 minutes").
  - Balance-over-time chart (inline SVG, no library): x = minutes, y = Nults, area bands labelled, the shop visit marked, purchases (in buyOrder, buy as soon as affordable while at the shop; after the first visit assume a shop visit at the end of every later area) shown as drops with item names. Deaths modelled as expected loss: each death drops the Nults carried, recovered with recoverChance.
  - First shop visit card: "You arrive with about X Nults. You can buy: …. You can't buy yet: …."
- **Real-choice checker** (✓/!, "Why?"), from the M4 goal "every shop visit is a real choice": 1. At the first visit the player can afford at least one item ("nothing to buy feels bad"). 2. They can't afford everything ("if you can buy it all, there is no choice"). 3. No item costs less than 1 minute of play ("too cheap to matter"). 4. Every item is affordable by the end of the last area. 5. Health upgrade time matches his plan within ±30 %. 6. Death cost: "one death costs about N Nults, about M min of play" — ! above 3 minutes ("players may quit").
- Buttons: Save as A / B, Load A / B, Reset to my answers, Lock it in.

### Decisions made while building (Phase 4)
- Routes: `#/bosses` (list of cards + "New boss"), `#/bosses/<uid>` (one card), `#/economy`. Code: `js/boss-rules.js` and `js/economy-model.js` (pure, no DOM), `js/boss-cards.js`, `js/economy.js` (screens), `js/tool-ui.js` (stepper, autosave, checker panel, notes shared by both).
- First-open cards are written as draft rows at once. They are only made when there is no `boss:` row at all, so deleting both never brings them back.
- Fallen general: boss1-attacks ("Warning, then attack, then punish window") is a rule, not attack names, so each phase starts with one unnamed attack (empty tell). His rule is quoted in the Why? of checker rule 3. Forest fly: "then back to swoop" means the pattern loops, so parts starting "back to" are not made into attacks.
- Phases: startsAt must stay between the next and the previous phase. "Add phase" copies the last phase's attacks at half its startsAt (so rule 5 flags it until he changes something); at most 5 phases.
- Rule 4 shows "the player can take N of the hardest hits" per phase (N = floor(startHealth / max damage)); ! when one attack does ≥ half of startHealth.
- Rule 6 with phases: each phase covers the health from its startsAt to the next one, using that phase's own loop. One phase = exactly the formula above. "If the player never misses a punish window."
- Rule 7 shows a quote mark, not ✓/!, unless boss1-fair is missing (then ! with a link to the question).
- Rule 2 uses the ant-warning answer's seconds (0.5) when it has a number, else the tuned antTell.
- Economy: the buy order is strict. At a shop the player buys the next item if they can afford it, else saves for it (they don't skip ahead). The first-shop card lists every item they could afford on its own.
- Deaths are spread evenly inside every area (also the tutorial); each loses the carried Nults minus recoverChance. Rule 6 uses the average loss, and names the worst area when it is clearly worse. death-revisit → recoverChance: all 0, half 50, drop 70, keep 100, own idea 70 if it talks about getting them back.
- Shop item prices come from the last number in the text ("Map 70 nults" → Map, 70). Unknown sources start at 10 Nults × 1 a minute.
- Editing after "Lock it in" (boss or economy) autosaves a draft, as with questions: the Game Doc keeps the last locked version until he locks again. There is no read-only mode.
- Game Doc: a "Bosses" section (after Boss 2) lists locked cards; the calculator summary is an extra item at the end of the existing "Economy" section, because the question bank already has an "Economy" section. Both only show once their tool is open.
- The sticky bar shows "Checker: N to look at"; tapping it scrolls to the checker (in portrait the checker sits above the phases / inputs).
- The chart is drawn for the card's real width (redrawn when the iPad turns), so its text stays readable in portrait. Tap or drag on it to read a minute. "Show the numbers as a list" gives the same data as text.

## Roadmap
- `content/roadmap.json` is the master list of features and milestones for the Studio (track S, the Game Designer tutorial) and the mini-engine (track E). Claude updates statuses (`done` / `building` / `next` / `planned` / `later`), done dates and `updated` in the same commit as each build.
- Screen `#/roadmap` (code `js/roadmap.js`), read-only, for Jayden and Dad: Home tile "Roadmap" (always open) and a "Roadmap" entry in the menu. Top: a segmented bar per track (one segment per milestone) with "N of M features done", and "Updated <date>". Filter chips All / Not done yet / Done. Milestone cards with status chip, done date, goal/note, "N of M done" and a feature checklist that opens and closes; building and next milestones start open, the rest closed.
- Loaded with fetch on each visit (`?v=GS_BUILD`, no-store). If it fails: "Can't load the roadmap. Check Wi-Fi and reopen." with a Try again button.

### After this
Progress map (M5), Playtest log (M6), Launch checklist (M7).

## Original doc (v5) — for content/gdd-v5.json
Story: Dad was King and Weaver with silk powers; you inherited them. The Skarr Clan attacks and kills your dad. Your own soldiers capture you and hand you to the Skarr. The Skarr put you in a cage that blocks silk. A Silk Fly lands on the cage, it breaks, you're free.
Progression: Tutorial Skarr Fortress → Area 1 Skarr Camp → Area 2 Moss Forest → Area 3 Bone Village (hub).
Tutorial: Skarr Ants (small, weak). Teaches movement, hitting, Silk Heal. Powers: Silk Hit + Silk Heal.
Area 1: Skarr soldiers. Boss General Skarr — big sword, slow strong swings. Beat him to unlock Moss Forest.
Area 2: Moss-Infected Pilgrims. Boss Moss Infected Beast Fly — Fly Charge, Silk Shots. After defeat you heal on its corpse and unlock Silk Shots.
Area 3 Bone Village: peaceful pilgrim village, no enemies, buy and rest. Shop sells Mask Shards; 4 shards = +1 mask.
Silk: meter on right, 10 hits = full. Heal costs full bar, heals 3 masks. Silk Shots: kunai-like, fast; 15 shots per full bar. Trade-off: 1 bar = 1 heal or 15 shots.
Core loop: hit enemies for silk; spend on shots or save for heal; beat boss to unlock next area; rest in village, buy shards.

## Mini-engine
See `ENGINE.md` (the spec for turning the Studio designs into one game) and track E in `content/roadmap.json`.
