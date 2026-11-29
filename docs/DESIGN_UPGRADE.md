# Design upgrade: a calmer screen, info on tap

**Goal:** the game screen is cluttered. Make it feel like a tower defence game: the board is the star, the controls are small icons, and details (ranges, costs, ghost info, paths) only appear when you tap something.

**Who reads this:** Codex (or any coding agent), together with `AGENTS.md`. Do one step at a time. After each step, stop, show the user what changed, and wait for a go-ahead.

---

## 1. Principles

1. **Board first.** The room should take as much of the screen as possible. Everything else is small and sits at the edges.
2. **Show on demand.** Nothing explains itself until you tap it. Tap a tool → see what it does. Tap a gadget → see its range. Tap a door → see which ghosts come through it.
3. **One place for details.** A single small info card (the "inspector") shows details for whatever is selected. Nothing else shows paragraphs of text.
4. **Icons over words.** Toolbar buttons are icons with a small number badge (planks left, time cost). The name appears in the inspector, not on the button.
5. **Numbers, not sentences.** "+15 s", "3 left", "0:42.3", not "Gadget time +15 s".
6. **Hints are rare.** Only the first-time lesson, one line at a time. No routine pop-ups.

---

## 2. What clutters the screen today

All in `src/client/game.ts` unless noted.

| Element | Where | What to do |
|---|---|---|
| Header: logo, night #, date, modifier chip, tries, mute, help | `game.html` `.top`, `renderHeader()` | Logo + night # on the left; one small pill for tries; mute and help as icons. Date and modifier move into the help / inspector. |
| "Wave 1 of 2 · Parlour" + bag text row | `renderPlanHud()` `.floor-tag` | Turn into one small chip on the board corner, e.g. `1/2 Parlour`. Bag becomes a badge on the gadget buttons. |
| "Gadget time +27 s · Goal: hold both floors · Par · Best" row | `renderPlanHud()` `.stats` | Keep only the running time cost as a small number next to Lock In. Par and best go to the results screen. |
| "Ghost Register · Hide Wisp paths · Inspect tile · Change carry" links | `renderPlanHud()` `.plan-links` | Remove the row. These become things you do by tapping the board (see step 4). Keep a single "eye" icon to show all paths. |
| 7 tool buttons, each with an icon + name + cost text | `TOOLS`, `renderPlanHud()` `.tool` | Icon only, with a tiny badge (`4`, `+15`). Name appears in the inspector when selected. |
| Undo / Reset / Lock In row | `renderPlanHud()` `.actions` | Undo as an icon. Reset moves into the inspector or a long-press. Lock In stays the one big button. |
| Gadget ranges drawn for every gadget | `draw()` `showRanges`, `render.ts` | Only draw the range of the selected or hovered gadget. |
| Ghost paths from every door, always | `draw()` `routes`, `routesFor()` | Off by default. Show the path for the door you tapped, or all of them while the eye icon is held/toggled. |
| Count badges on every door | `waveBadges()`, `render.ts` `drawWaveBadges` | Replace with a small dot or number on the door. Full list in the inspector when the door is tapped. |
| Hint bubble over the board | `hint()`, `TUTORIAL` | Keep for the first-time lesson only. Remove routine hints like the gadget description after placing. |
| Night HUD: wave label, clock, ghosts left, speed ×3, flashlight, spare planks | `renderNightHud()` | Clock + ghosts left as one chip on the board. Speed as one button that cycles 1×/2×/4×. Flashlight as an icon button. Spare planks as a badge. |
| Results card: many lines and badges | `renderResults()` | Big time, rank, one comparison line, the main buttons. Badges and charts go into a "Details" section. |

---

## 3. Target layout (phone)

**Planning**
```
┌──────────────────────────────┐
│ Shut-In #9        2/3  🔇  ? │  ← one thin row
├──────────────────────────────┤
│ [1/2 Parlour]                │  ← small chip on the board
│                              │
│          (the room)          │
│                              │
│ ┌──────────────────────────┐ │
│ │ Lantern  +15 s           │ │  ← inspector, only when
│ │ Beam at one ghost · 3 ▢  │ │    something is selected
│ │ [Remove]                 │ │
│ └──────────────────────────┘ │
├──────────────────────────────┤
│ ▦4  🏮+15  🔔+12  🧂+8  ⇄3  ✂ │  ← icon toolbar with badges
│ ↶          +27 s  [ LOCK IN ]│
└──────────────────────────────┘
```
(The emoji here are only placeholders for the existing canvas icons. Don't use emoji in the game.)

**Night**
```
│ [0:42.3 · 4 left]       2× 🔦│  ← chip + two icon buttons over the board
```

**Between waves**
```
│ Tap up to 2 gadgets to carry │  ← one line
│ [ Head upstairs ]            │
```

---

## 4. Steps

Each step: what to change, where, how to check it, and a prompt to paste into Codex.

### Step 0: Branch

Work on a branch so the current version stays safe.

> **Prompt:** Read `AGENTS.md` and `docs/DESIGN_UPGRADE.md`. Create a git branch called `design-cleanup` from `main`. Don't change any code yet. Then run the checks from AGENTS.md and tell me if they pass.

### Step 1: The inspector card

Add one info card that shows details for the current selection. This is the base for everything else.

- New element in `game.html`, e.g. `<div id="inspector" class="inspector hidden">` above the HUD (or a bottom sheet inside `.stage`).
- A `renderInspector()` in `game.ts` that fills it from state: selected tool, selected placed gadget, selected furniture, selected opening (door/window/stairs), or nothing (hidden).
- Content per selection:
  - **Tool** (nothing placed yet): name, cost, one-line description (`GADGETS[kind].blurb`).
  - **Placed gadget:** name, range, cost, a Remove button. Draw its range on the board.
  - **Furniture:** name, HP, shoves left, Break button (the arrows for shoving already exist).
  - **Door/window/stairs:** list of ghosts coming through it (icon + name + count), a "Show path" button.
- Tapping empty floor with no tool closes it. It must never cover the tile you tapped (place it at the bottom of the board, or flip to the top if the tile is low).

**Check:** tap each kind of thing and see the right card. Nothing else changed yet.

> **Prompt:** Do step 1 of `docs/DESIGN_UPGRADE.md`: add the inspector card. Don't remove any existing UI yet. Show me screenshots at 375 px of the card for a tool, a placed gadget, furniture and a door.

### Step 2: Icon toolbar

- `TOOLS` buttons become icon-only with a small badge: planks left, time cost (`+15`), shoves left. Keep `aria-label` with the full name.
- Selecting a tool shows its details in the inspector (step 1) instead of a hint.
- Undo becomes an icon button. Move Reset into the inspector (shown when nothing is selected) or behind a long-press on Undo. Ask the user which.
- Lock In stays big, with the running time cost (`+27 s`) next to it.

**Check:** all 7 tools fit in one row at 375 px with 44 px targets; screen readers still read the names.

> **Prompt:** Do step 2: make the toolbar icon-only with badges, as described. Ask me where Reset should go before changing it.

### Step 3: Remove the text rows

- Remove the `.stats` and `.plan-links` rows and the bag text from `renderPlanHud()`.
- Wave/floor becomes a small chip in the top-left corner of the board.
- The Ghost Register stays available from the help (`?`) screen, and its per-ghost info now also appears when tapping a door.
- "Inspect tile" is no longer needed: tapping with no tool selected inspects.
- "Change carry" moves into the inspector when upstairs (shown when nothing is selected).

**Check:** the HUD under the board is at most two rows (toolbar + Lock In row).

> **Prompt:** Do step 3: remove the text rows under the board and move each feature where the guide says. List every feature you moved and where it is now.

### Step 4: Calmer board

In `draw()` and `render.ts`:
- Gadget range circles: only for the selected/hovered gadget or the tool you're about to place.
- Ghost paths: off by default; on for the tapped door, or for all doors while the eye icon is on.
- Door badges: a small number dot instead of the ghost-icon pill. Full list in the inspector.

**Check:** a fresh room shows only the room, the furniture and small dots on the doors.

> **Prompt:** Do step 4: only draw ranges and paths for what's selected, and make the door badges small dots. Show me before/after screenshots.

### Step 5: Night HUD

In `renderNightHud()`:
- One chip over the board: clock + ghosts left.
- Speed: one button cycling 1× → 2× → 4×.
- Flashlight: an icon button (glows when armed). Spare planks: a badge on a plank icon.
- Wave label: the same small chip as in planning.

**Check:** during a night the area under the board is one row, or the controls float over the board corners.

> **Prompt:** Do step 5: simplify the night HUD as described.

### Step 6: Hints and results

- `hint()`: keep only the first-time lesson (`TUTORIAL`, warm-up) and real errors. Remove routine hints (gadget blurbs after placing, "Tap a piece of furniture…"), since the inspector covers them.
- `renderResults()`: big time, rank and streak, one comparison line, the main buttons. Put badges, charts and yesterday's best into a collapsible "Details" section.

> **Prompt:** Do step 6: cut the routine hints and slim the results card as described. Show me every hint text that is still left.

### Step 7: Polish and check

- Spacing, colours and font sizes consistent with `splash.css` (`--paper`, `--brass`, `--ink`).
- Check 375 px, 430 px and desktop; planning, night, between waves, results, help, warm-up lesson.
- Run all checks from `AGENTS.md`.
- Retake the screenshots in `submission/media/` if the look changed a lot.

> **Prompt:** Do step 7: polish, run all checks, and give me a short list of what changed overall with before/after screenshots.

---

## 5. Decisions for the user

Codex should ask about these instead of guessing:

1. Inspector position: bottom of the board, or next to the tapped tile?
2. Where does Reset go: inside the inspector, or long-press on Undo?
3. Keep tool names visible on desktop (wide screens have room), or icon-only everywhere?
4. Ghost paths: a toggle (eye icon) or only while held down?
5. Keep the Ghost Register as its own screen, or only inside help?

## 6. Don't change

- Game rules, numbers and the simulation (`src/shared/`), the server (`src/server/`).
- The canvas art style (forest, house, furniture, ghosts) unless asked. This task is about the interface around it.
- The warm-up lesson's behaviour, the try/resume logic, and `window.shutinDebug`.
