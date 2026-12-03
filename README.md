<p align="center">
  <img src=".github/media/hero.png" alt="Shut-In: a lit house in a dark forest at night, with ghosts drifting in from the trees" width="100%">
</p>

<p align="center">
  <a href="https://www.reddit.com/r/shut_in_nights_dev"><img alt="Play on Reddit" src="https://img.shields.io/badge/play-r%2Fshut__in__nights__dev-f4cb82?style=for-the-badge&labelColor=1b2331&logo=reddit&logoColor=f4cb82"></a>
  <img alt="Built with Devvit Web" src="https://img.shields.io/badge/built_with-Devvit_Web-f4cb82?style=for-the-badge&labelColor=1b2331">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-f4cb82?style=for-the-badge&labelColor=1b2331&logo=typescript&logoColor=f4cb82">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-f4cb82?style=for-the-badge&labelColor=1b2331"></a>
</p>

<p align="center">
  <a href="https://www.reddit.com/r/shut_in_nights_dev"><b>Play tonight's house</b></a>
  &nbsp;·&nbsp; <a href="#how-a-night-works">How it plays</a>
  &nbsp;·&nbsp; <a href="#under-the-hood">Under the hood</a>
  &nbsp;·&nbsp; <a href="#run-it-locally">Run it locally</a>
</p>

<br>

<table>
<tr>
<td width="320" valign="top">
<img src=".github/media/gameplay.gif" alt="A night in Shut-In: planning the parlour, the first wave, carrying gadgets upstairs and the results" width="300">
</td>
<td valign="top">

### One house a day. Everyone gets the same one.

**Shut-In** is a daily puzzle game that lives inside a Reddit post. Every night at midnight UTC a new old house appears, and the whole subreddit tries to survive it.

Board up the parlour and hold the first wave of ghosts from your armchair. Then grab two of your gadgets, climb the stairs and hold the bedroom while ghosts come through the windows and up the stairwell behind you.

Your score is your **Lockdown Time**: how long the night takes, plus a time cost for every gadget you used. Spend less, finish faster, climb the board.

|  |  |
|---|---|
| **Length** | A few minutes a night |
| **Tries** | 3 a night, your best counts |
| **Platform** | Reddit, on phone and desktop |
| **New house** | Every day at 00:00 UTC |

</td>
</tr>
</table>

## How a night works

| | Step | What you do |
|:-:|---|---|
| **1** | **Plan the parlour** | No timer. Board doors and windows, shove or break furniture, and place gadgets from your bag. Tap any door to see who comes through it and the path they'll take. |
| **2** | **Lock in** | The first wave starts. You can freeze ghosts once with your flashlight and repair planks with spares. |
| **3** | **Grab two gadgets** | If the parlour holds, pick up to two of the gadgets you placed. Carried gadgets cost nothing extra upstairs. |
| **4** | **Hold the bedroom** | The second wave comes through the windows and up the stairs. Survive it and your Lockdown Time is posted. |

Every night has its own top 50, and an all-time board shows each player's best time and the night they set it. New players get a short, unranked warm-up night. Old posts stay playable: you get 3 tries on each past night too, and those times go on its leaderboard tagged late. You can watch a replay of every run, including the moment a ghost got through.

## Your toolkit

Your bag holds **4 gadgets** for the whole night (3 on Minimalist Wednesday, 5 on Sundays). Planks are free but limited.

| | Item | Time cost | Reach | What it does |
|:-:|---|:-:|:-:|---|
| <img src=".github/media/icons/plank.png" width="48" alt=""> | **Plank** | free | – | Boards up a door, window, stairwell or tile. Ghosts have to break through. |
| <img src=".github/media/icons/lantern.png" width="48" alt=""> | **Lantern** | +15 s | 3 tiles | A steady beam at one ghost at a time. |
| <img src=".github/media/icons/bell.png" width="48" alt=""> | **Bell** | +12 s | 2 tiles | Chimes at every ghost nearby at once. |
| <img src=".github/media/icons/salt.png" width="48" alt=""> | **Salt Bowl** | +8 s | 2.5 tiles | Ghosts in range move and break things at half speed. |

## Who's coming

| | Ghost | Toughness | Speed | Watch out for |
|:-:|---|:-:|:-:|---|
| <img src=".github/media/icons/wisp.png" width="48" alt=""> | **Wisp** | 3 | 1.0 tiles/s | The usual visitor. Breaks barricades. |
| <img src=".github/media/icons/poltergeist.png" width="48" alt=""> | **Poltergeist** | 10 | 0.6 tiles/s | Slow and tough. Tears through barricades three times as fast. |
| <img src=".github/media/icons/shade.png" width="48" alt=""> | **Shade** | 1 | 1.8 tiles/s | Glides over furniture, but can't get past planks. |
| <img src=".github/media/icons/banshee.png" width="48" alt=""> | **Banshee** | 4 | 0.8 tiles/s | Her wail silences gadgets near her for a moment. |
| <img src=".github/media/icons/twin.png" width="48" alt=""> | **Twins** | 5 | 0.8 tiles/s | When laid to rest, splits into two quick Wisplings. |

And on Sundays, the **Master of the House** shows up: toughness 30, and it smashes barricades six times as fast as a Wisp.

## A different night every day

| Day | Night | Twist |
|---|---|---|
| Monday | Quiet Night | A gentle start to the week. |
| Tuesday | Power Cut | Lanterns only reach 2 tiles. |
| Wednesday | Minimalist | Every gadget costs 1.5× the time, and your bag holds 3. |
| Thursday | Poltergeist Night | Extra Poltergeists. |
| Friday | Moving Day | Extra shoves, heavier furniture. |
| Saturday | Shade Swarm | Lots of fast Shades. |
| Sunday | The Master of the House | Something big is coming. Your bag holds 5. |

## Screenshots

<p align="center">
  <img src=".github/media/gallery.png" alt="Four phone screenshots: planning the parlour with a door inspected, the first wave, planning the bedroom with a carried Bell, and the results card" width="100%">
</p>

## Under the hood

- **One simulation, run twice.** The game runs at a fixed 20 ticks per second with whole-number maths only, so the same plan always plays out the same way. The browser plays it for you, and the server replays it to check your score. A faked time simply doesn't match.
- **Locked builds.** Your parlour is locked on the server when a try starts, and your bedroom when wave two starts. You can't watch a night and then quietly change the plan.
- **Every house is solvable.** Each day's house comes from a seed (the date). A built-in solver plays it before anyone else does, sets the par time and rerolls any layout it can't beat.
- **No image or sound files.** The forest, house, furniture, ghosts, music and sound effects are all drawn and synthesised in code, so the post loads fast inside Reddit.
- **Built for the feed.** The feed post never traps your scroll, the game works at phone size with 44 px touch targets, and it respects reduced motion.
- **Reddit-native.** Your snoovatar sleeps in the bed, streak flair (Candle, Lantern, Lighthouse, Dawn) grows each night you play, and you can post your time as a comment in one tap.

```mermaid
flowchart LR
  feed["Feed card<br/>in the Reddit feed"] -->|Play| game["Game screen<br/>canvas + Web Audio"]
  game -->|"your plan and taps"| api["Server<br/>Hono on Devvit"]
  game -.->|"plays the night"| sim{{"Shared simulation<br/>src/shared/game"}}
  api -.->|"replays it to check"| sim
  api <-->|"scores, streaks,<br/>locked builds"| redis[("Redis")]
  cron["Daily scheduler<br/>00:00 UTC"] -->|"new house,<br/>new post"| api
```

### For moderators

- Installing the app posts tonight's house right away, and a new post goes up every day at 00:00 UTC.
- The subreddit menu has **Post tonight's Shut-In room** in case you need one now. It never makes duplicates.
- A pinned **Hall of Fame** post shows the all-time leaderboard. It is created and pinned when the app is installed or updated, and **Post the Shut-In Hall of Fame** in the subreddit menu re-pins it if it gets unpinned.
- Shared results go under the post's pinned comment, so the thread stays readable.

### What it stores

Per day: the house, each player's best time and number of tries, and that night's leaderboard. Per player: their streak. All of that expires after about a month. The all-time leaderboard keeps one row per player for good: their best time and the night they set it. Logged-out viewers play unranked, and nothing is saved for them. Times set on an old post are saved but tagged late, and don't count for streaks.

### Project layout

```
src/
  client/         the post: feed card, game screen, canvas art, sound
    lib/          render.ts (board), forest.ts (house and woods), music.ts, sound.ts
  server/         Hono routes: start, upstairs, submit, share, daily post
  shared/game/    rules shared by client and server
    sim.ts        deterministic night simulation
    daily.ts      the seeded house for each date
    solver.ts     finds par and checks every house can be beaten
tools/
  simcheck.ts     plays a week of houses and checks they're all solved
  readme-art.py   builds the images in this README
```

## Run it locally

You need Node 24 or newer.

```bash
npm install
npm run local       # browser preview at http://localhost:5174/game.html, no Reddit needed
npm run simcheck    # plays 7 days of houses; must print ALL SOLVED
npm run dev         # playtest on your own test subreddit (run `npm run login` first)
```

To ship a version to a subreddit, upload it and then install it:

```bash
npx devvit upload
npx devvit install <your_subreddit> shut-in-nights
```

The full rules and numbers are in [`GAME_RULES.md`](GAME_RULES.md). Notes for coding agents are in [`AGENTS.md`](AGENTS.md).

## Made for

Reddit's **Game of the Day** hackathon, 2026.

Released under the [MIT license](LICENSE).
