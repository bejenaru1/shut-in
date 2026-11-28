# Game Rules — Draft v0.3

> **v0.3 changes (2026-11-22), these override anything below:**
> - **Two-storey mansion, two waves.** Wave 1 is in the ground-floor **parlour** (you sit in an armchair). Wave 2 is in the upstairs **bedroom** (you in bed). Ghosts upstairs come through windows **and up the stairs**; the stairwell can be boarded up like an opening. Downstairs, the foot of the stairs must be kept clear.
> - **Gadget bag:** a fixed number of gadgets for the whole night (4; 3 on Minimalist, 5 on Sunday).
> - **Grab your items:** if you survive wave 1, tap up to **2** of your placed gadgets to carry upstairs. Carried gadgets cost no extra time when placed again; anything else upstairs comes out of the bag and adds its time.
> - **Score:** clear time of both waves + gadget time (carried gadgets counted once).
> - **New ghosts:** **Banshee** (her wail silences gadgets within 2 tiles for 1.5 s, every 4 s) and **Twins** (split into two fast **Wisplings** when laid to rest).
> - **Music:** original generated music-box waltz; ducks under sound effects; its own on/off switch in Help.
> - Flashlight: once per wave. Spare planks: per floor. 3 tries per night still count the whole night as one try.

Working title: **Shut-In** (placeholder, check the name is free before launch)
Hackathon: Reddit's Game of the Day (deadline 2026-12-08)

> One room in an old house. One night. Board it up, rearrange the furniture, and keep the ghosts away from your bed.

Items marked **[DECIDE]** are defaults that you may still want to change.

**Changes since v0.1:** ghost theme; a different penalty for each gadget; furniture can be shoved, not only broken; you can act during the night (flashlight and plank repairs).

---

## 1. The pitch in one paragraph

Every day the subreddit gets the same room in an old house: walls, a few doors and windows, some heavy old furniture, and you hiding in bed in the middle. Tonight ghosts are coming in through the openings. You plan with planks, shove furniture into place, and set out gadgets, then press **Lock In** and get through the night, with a flashlight and a few spare planks for emergencies. If no ghost reaches your bed, you survive. Your result is your **Lockdown Time**: how fast the room was cleared plus a penalty for each gadget you used. Lower is better. Then you see how the whole subreddit did it.

## 2. Theme

**Ghosts in an old house.** Spooky, not gory: ghosts are *laid to rest* (they fade away), never killed. That keeps it safe for all audiences.
- The walls of the house are old and blessed, so ghosts can only come in through doors and windows.
- Gadgets are old-house objects: lanterns, bells, bowls of salt.
- Visual direction: dark blue night, warm candlelight, pale glowing ghosts. High contrast between light and dark keeps it readable on phones.

## 3. The board

- The room is a grid of **8 × 10 floor tiles**, surrounded by walls.
- **Openings**: 2–4 doors or windows set into the walls. Ghosts enter only through openings.
- **Furniture**: 3–6 pieces (1×1, 1×2, or 2×2): wardrobes, dressers, chairs, a piano. Furniture is solid and heavy (see section 7).
- **You**: a fixed 1-tile spot (the bed). If any ghost reaches it, you lose.

## 4. Two phases

### Phase 1 — Plan (untimed)
Thinking time is **not** scored. It's a puzzle, so people play at their own pace. Everything in planning can be undone freely. Only what's on the board when you press **Lock In** counts (this blocks the place-and-delete exploit).

All actions are taps:

| Action | Cost | Effect |
|---|---|---|
| **Board up** an opening or a floor tile | 1 plank | Places a plank barricade (100 HP). Two on the same tile stack to 200 HP. |
| **Place a gadget** on a floor tile | its time penalty (section 5) | Gadget is solid and can't be damaged |
| **Shove** a piece of furniture | 1 shove (2 for a 2×2 piece) | Slides it 1 tile in the chosen direction |
| **Break down** a piece of furniture | free | Removes it and gives you planks (1 per tile it covered) |

Each day's room card shows your starting **planks** and **shoves**.

Breaking furniture gives you planks but opens up the room. Shoving keeps the furniture as a heavy wall, but only where you can get it. Choosing between the two is the core daily decision.

### Phase 2 — The Night
- The night is a fixed, scripted set of waves (same for everyone that day). Watch at 1×, 2×, or 4× speed.
- You can't move furniture or gadgets once the night starts, but you have two ways to act (section 8).
- The night ends when every ghost has been laid to rest (**clear**) or a ghost reaches your bed (**fail**).

## 5. Win, lose, and score

- **Fail**: a ghost reaches your bed. The attempt shows "Survived 0:34" and isn't ranked.
- **Clear**: every ghost has been laid to rest.

**Lockdown Time = clear time + the penalty for each gadget used.** Lower is better.

| Gadget | Penalty |
|---|---|
| Salt Bowl | +8 s |
| Bell | +12 s |
| Lantern | +15 s |

Example: cleared in 0:42 with 1 Lantern and 1 Salt Bowl gives 0:42 + 0:15 + 0:08 = **1:05**.

(Tuned on 2026-11-22 with the solver: across 21 test days its best builds used Lantern 20×, Bell 19×, Salt 6×.)

- More or stronger gadgets clear the room faster but cost more time. That tension is the puzzle.
- Different penalties mean "which gadget?" matters as much as "how many?"
- The results card always shows the breakdown, so the number is easy to understand.

**[DECIDE]** The penalty values are tuning numbers and will likely change during playtesting.

## 6. Attempts per day

**3 attempts per day, best one counts.** Bite-sized, lets you learn from a failed night, and everyone has the same chances.

## 7. Pieces (MVP set)

### Barricades
| Piece | HP per tile | Notes |
|---|---|---|
| **Plank** | 100 | Placed in planning, or as a repair during the night |
| **Furniture** | 300 | Heavy and solid. Ghosts can tear through it, slowly |

### Furniture rules
- **Shoving**: tap a piece, then pick a direction. It slides 1 tile.
- The tiles it moves into must be empty floor: no planks, gadgets, the bed, or other furniture. A 2×2 piece needs its whole leading edge free.
- You **can** shove furniture onto the floor tile right in front of a door or window. Blocking a door with a wardrobe is the barricade fantasy.
- You can shove the same piece several times, as long as you have shoves left.
- Breaking a piece removes it for good, so you can't shove it afterwards.

### Gadgets
| Gadget | Range | Effect | Penalty |
|---|---|---|---|
| **Lantern** | 3 tiles | Single target, steady beam (1 hit every 0.7 s) | +15 s |
| **Bell** | 2 tiles (area) | Chimes once a second, hits every ghost nearby | +12 s |
| **Salt Bowl** | 2.5 tiles (area) | No damage; ghosts move and break barricades at half speed | +8 s |

While planning, the board shows how many of each ghost will come through every opening, and a dotted path for where they'll walk with your current setup. During the night, an opening glows just before a ghost arrives.

Line of sight is ignored for the MVP (simpler, predictable).

### Ghosts
| Ghost | Speed | Strength (HP) | Special |
|---|---|---|---|
| **Wisp** | normal | 3 | Tears through barricades at normal speed |
| **Poltergeist** | slow | 10 | Tears through barricades 3× faster |
| **Shade** | fast | 1 | Glides **over furniture**, but **can't** get past planks |

That gives each barricade a job: furniture is strong but Shades glide over it, and planks are weaker but stop Shades completely.

### How ghosts move
- Each ghost takes the cheapest route to your bed.
- Moving across a tile costs time. A barricade isn't a wall: it's a tile that costs time to tear through, more for furniture than for planks. So a ghost picks between a long open route and a short route through a barricade.
- That's why you're allowed to fully seal the room: ghosts will break the weakest point, and you choose where that is.
- A Shade with no route waits at the nearest plank until another ghost breaks it.
- **Rule against stalemates**: if only Shades are left and none can reach you, they fade after 5 seconds and count as laid to rest.

## 8. Acting during the night

You can't change your build, but you can react:

| Action | How | Limit |
|---|---|---|
| **Flashlight** | Tap a tile: every ghost within 1 tile freezes for 2 seconds | Once per night |
| **Repair** | Tap a plank barricade: +100 HP | Uses one plank you kept back during planning |

- Unspent planks become repair planks, so you choose between placing everything up front or keeping some for emergencies.
- Repairs only work on existing plank barricades (not furniture, not empty tiles).
- **[DECIDE]** Night actions don't add to your Lockdown Time. Using them well is the skill. Alternative: each repair costs +3 s.
- Keep it calm and tap-only. The best builds should clear without any night actions, so the game stays a planning puzzle with a little reaction on top.
- To prevent cheating, the client sends your placements **and** a log of night actions with their exact sim tick. The server re-runs the night and computes the score itself.

## 9. Daily content

The scheduler posts a new room every day at **00:00 UTC**. Each room is defined by:
- layout (openings, furniture, bed position)
- starting planks and shoves
- the wave script (which ghost enters which opening at what time)
- a **par** Lockdown Time (the best time the solver found without night actions)
- the day's modifier

### Weekly rhythm **[DECIDE]**
| Day | Modifier |
|---|---|
| Mon | **Quiet Night**: small room, 2 openings, good for new players |
| Tue | **Power Cut**: Lanterns have range 2 |
| Wed | **Minimalist**: all gadget penalties ×1.5 |
| Thu | **Poltergeist Night**: extra Poltergeists |
| Fri | **Moving Day**: extra shoves, heavier furniture |
| Sat | **Shade Swarm**: lots of fast Shades |
| Sun | **The Master of the House**: one huge ghost (high HP, tears through barricades fast) |

### Fair and solvable
- Rooms are made by a generator, then checked by a solver script before they're posted. Only solvable rooms go out, and the solver sets the par time.
- The simulation is deterministic: the same build and the same night actions give the same result every time. Any randomness is seeded by the date.

## 10. Results card (one screen)

- Survived or failed, then **Lockdown Time** with the breakdown (clear time + each gadget's penalty).
- Your rank today and your percentile.
- Two histograms of today's community: **total gadget penalty** and **clear time**, with you marked on each.
- Badges for the run, e.g. "No flashlight", "No repairs".
- Your streak.
- Buttons: **Share my setup** (posts a comment as you, only when you tap it; it replies to the pinned daily comment), and **Come back tomorrow**.
- A teaser: "Yesterday's best setup" (revealed only a day later, so nobody can copy today's).

## 11. Reddit layer

- **Flair** by streak: Candle → Lantern → Lighthouse → Dawn.
- **Daily post** with a pinned comment where shared setups collect.
- **Yesterday's best setup** shown on today's post, so people learn from each other.
- Stretch goal: a **room editor**. Players submit rooms, the community votes, and the winner becomes a future daily ("Room by u/...").

## 12. Screens

1. **Feed post (inline)**: today's room preview, date, puzzle number, modifier, your streak, a **Play** button. Taps only (Reddit rejects inline posts that block scrolling).
2. **Plan (expanded)**: the grid, a toolbar (plank, shove, break, the three gadgets), plank and shove counts, the running penalty preview, **Lock In**.
3. **Night (expanded)**: the simulation, a speed toggle, the flashlight button, the repair plank count.
4. **Results (expanded)**: section 10.

First-time hints (contextual, no rules page):
1. "Tap a window to board it up."
2. "Tap the wardrobe, then an arrow, to shove it."
3. "Tap the floor to place a Lantern. It adds 15 s."
4. "Lock In when you're ready."
5. (During the first night) "Tap a tile to use your flashlight once."

## 13. MVP vs stretch

**MVP (must ship):** the board, planning (planks, shove, break, three gadgets), three ghosts, the deterministic sim, the flashlight and repairs, scoring, 3 attempts, the daily scheduler, the solver check, the results card with histograms, streak, flair, share-as-comment.

**Stretch:** weekday modifiers beyond 2–3, the Sunday boss, a replay of the best setup, the room editor.

## 14. Open questions

- Should night actions cost time?
- Are the penalty values (10 / 15 / 20 s) right? Settle in playtesting.
- How many shoves per day is fun? Start around 4 and tune.
