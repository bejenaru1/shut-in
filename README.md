# Shut-In

A daily puzzle game for Reddit. Every night the subreddit gets the same old two-storey house. Ghosts are coming in. Hold the parlour downstairs through the first wave, grab up to two of your gadgets, then hold the bedroom upstairs through the second, with ghosts climbing the stairs too. Board up the openings, shove the furniture around, and use as few gadgets from your bag as you can.

Your score is your **Lockdown Time**: how long it takes to lay every ghost to rest, plus a time penalty for each gadget you used. Lower is better. Everyone plays the same room, so the results screen shows how your setup compares with the rest of the community.

## How to play

1. **Plan** (no timer): tap to place planks, gadgets (Lantern, Bell, Salt Bowl), shove furniture one tile, or break furniture into planks.
2. **Lock In**: the night starts. You can use your flashlight once to freeze ghosts, and spend spare planks to repair barricades.
3. **Results**: your time, rank, streak, and how everyone else did. You get 3 tries per night; your best counts.

Each weekday has a twist (Power Cut, Minimalist, Poltergeist Night, Moving Day, Shade Swarm, and a Sunday boss).

While planning, every door and window shows which ghosts will come through it, and a dotted line shows the path they'd take with your current setup. Out of tries? **Practice past nights** replays any of the last seven rooms, unranked, as often as you like. Sound effects can be muted from the header. After a night you can **Watch replay**, and if a ghost got through, the results tell you which one, through which opening, and what tends to stop it. First-time players get a short welcome with an optional unranked warm-up on an easy night.

## For moderators

- Installing the app creates tonight's post automatically.
- A new post is created every day at 00:00 UTC by the scheduler.
- Moderators can also use the subreddit menu item **Post tonight's Shut-In room** (it won't create duplicates).
- Players can tap **Post my result as a comment**, which posts a short comment from their own account (time only, no spoilers) under the pinned comment.
- Players earn a streak flair (Candle, Lantern, Lighthouse, Dawn).

## Data

The app stores, per day: the room, each player's best time and attempt count, and a leaderboard. Per player: their streak. All keys expire after about a month. Scores are checked on the server by replaying the night, so they can't be faked. The ground-floor build is locked when a try starts and the upstairs build when wave 2 starts, so a try can't be re-planned after watching it. Logged-out viewers and old posts play unranked.

## Development

```
npm install
npm run local      # browser-only preview at http://localhost:5174/game.html
npm run dev        # Devvit playtest on your test subreddit (needs `npm run login`)
npm run deploy     # type-check, lint, upload
```

Game rules and tuning numbers live in `src/shared/game/config.ts`. The simulation (`src/shared/game/sim.ts`) is deterministic and runs on both the client and the server. `node` balance check: `npx esbuild tools/simcheck.ts --bundle --platform=node --format=esm --outfile=dist/simcheck.mjs && node dist/simcheck.mjs 14`.
