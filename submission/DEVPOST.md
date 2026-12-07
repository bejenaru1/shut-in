# Devpost submission: Shut-In

Paste each section into the matching Devpost field. Edit anything that doesn't sound like you.

---

## Project name

Shut-In

## Tagline (max 200 characters)

A daily ghost-defence puzzle for Reddit. Hold the parlour, grab your gadgets, hold the bedroom upstairs. Fewer gadgets, better time.

## Links

- App listing: https://developers.reddit.com/apps/shut-in-nights
- Demo post: https://www.reddit.com/r/shut_in_nights_dev/comments/1yajg81/shutin_11_wednesday_dec_2_minimalist/
- Subreddit: https://www.reddit.com/r/shut_in_nights_dev
- Video: https://youtu.be/ibi1m9B0Q-8

## Built with

typescript, devvit, reddit, html5-canvas, web-audio-api, redis, hono, node.js, vite

---

## Inspiration

I really like tower defence games, and I wanted to build one that fits into a few minutes a day. The idea I started from was simple: you are in a room, the ghosts want in, and you barricade yourself. Your score depends on how fast the night is over and how many turrets you needed to get there, which means that placing one more gadget is always a real decision and not a free win.

Then the house grew a second floor. Surviving the parlour and running upstairs with only two of your gadgets turned out to be the part that makes people stop and think.

## What it does

Every night the whole subreddit gets the same two-storey house, generated from the date.

1. **Wave 1, the parlour.** You sit in your armchair. You board up doors and windows with planks, shove furniture in front of openings or break it down for more planks, and place gadgets: a Lantern (+15 s), a Bell (+12 s) or a Salt Bowl (+8 s).
2. **Grab your gadgets.** If the parlour holds, you can pick up 2 of the gadgets you placed and carry them upstairs.
3. **Wave 2, the bedroom.** Ghosts come through the windows and also up the stairs. Carried gadgets cost nothing extra, anything new comes out of your bag, which only holds about 4 gadgets for the whole night.

Your Lockdown Time is the time both waves take plus the time cost of every gadget you used. You get 3 tries a night and your best one counts.

The ghosts all behave differently. Shades glide over furniture but can't get past planks, Poltergeists tear through barricades, the Banshee's wail silences gadgets near her for a moment, and the Twins split into two fast Wisplings when they fall. Each weekday has a twist (Power Cut, Minimalist, Poltergeist Night, Moving Day, Shade Swarm), and on Sunday the Master of the House comes.

While planning you can see which ghosts will come through each door and the path they will take with your current setup, so the puzzle is fair before you press Lock In. During the night you still have a flashlight to freeze ghosts once, and spare planks for repairs.

The Reddit side:

- every night has its own top 50 leaderboard, one tap from the post in the feed or from the results screen;
- an All time board keeps each player's best time and the night they set it, and a pinned Hall of Fame post shows it at the top of the subreddit;
- the results screen shows your rank and how your gadget time and clear time compare with everyone else that night;
- your streak becomes your user flair (Candle, Lantern, Lighthouse, Dawn);
- you can post your result as a comment under the daily post;
- the app posts a new house every day at midnight UTC, and old posts stay playable, with late times saved and tagged on that night's leaderboard;
- first-time players get a short warm-up lesson, and logged-out visitors can still play unranked.

## How we built it

Shut-In is a Devvit Web app written in TypeScript. The client draws everything on an HTML canvas, without a game engine and without image files: the night forest, the log house, the furniture, the ghosts and the animated feed post are all drawn in code. The sound effects and the background music are generated live with the Web Audio API, so there are no audio files either.

The most important decision was making the simulation deterministic. The same setup always plays out exactly the same way, tick by tick at 20 ticks per second, and the same code runs on the client and on the server. Because of this the server never trusts a score from the browser, it replays the whole night itself before saving it. The ground-floor setup is locked on the server when a try starts and the upstairs setup when the second wave starts, so a try can't be re-planned after watching it.

Each daily house comes from a generator seeded by the date. A solver then plays the house many times with random setups and hill climbing, and only houses it can clear are posted. The solver's best time becomes the par. I also used it to balance the gadgets: at first the solver picked the Lantern almost every time, so the Bell and the Salt Bowl got cheaper and wider until all three were being used.

Scores, tries, streaks, the leaderboard and the daily charts are stored in Redis, with transactions so two players finishing at once can't break the numbers. The server uses Hono.

I built Shut-In with the help of an AI coding assistant (Claude Code), and did the design decisions, testing and tuning together with it.

## Challenges we ran into

The hardest part was keeping the browser and the server in agreement. One small difference, like the order the gadgets fire in, would make a replay come out different and the server would reject a fair score. I wrote a check that replays the solver's best night for the next weeks and fails if the result is different from par by even one tick.

Balance took longer than I expected. The first version was basically a Lantern game, and fixing that took several rounds of changing ranges, cooldowns and time costs, then running the solver again.

Then there is real life: people close the app or lose connection in the middle of a night. A try is now saved as you play, and reopening the post continues the same night without using another try.

Also, Reddit rejects posts that trap scrolling in the feed, so the feed post only uses taps and the game itself opens full screen.

## Accomplishments that we're proud of

- The house, the forest and every ghost are drawn in code, with no image files, and the music is generated live.
- A score can't be faked, because the server replays every night itself.
- Every daily house is checked by the solver before anyone sees it, so there is never an unbeatable night.
- The second floor and the "grab two gadgets" moment changed it from a placement puzzle into something with a real decision in the middle.

## What we learned

I learned how much a game depends on testing with real numbers instead of feelings. The solver showed problems with the balance much faster than playing by hand. I also learned how Devvit works with a client, a server and Redis, and how to make a game that is fair when everyone plays the same level.

## What's next for Shut-In

- Community houses: players design a house, the subreddit votes, and the winner becomes a future daily.
- More ghosts and a third floor for weekend nights.
- A weekly leaderboard and replays of the best night on the board.

---

## Gallery (upload in this order)

| File | Caption |
|---|---|
| `media/01-feed-post-wide.png` | The daily post in the Reddit feed |
| `media/02-parlour-plan.png` | Planning the parlour: tap a door to see who comes through it and their path |
| `media/03-parlour-night.png` | Wave 1: a Wisp at the boarded window, another one inside |
| `media/04-grab-your-gadgets.png` | Between the waves: grab up to 2 gadgets to carry upstairs |
| `media/05-bedroom-plan.png` | Planning the bedroom: the carried Bell is free, and ghosts also come up the stairs |
| `media/06-bedroom-night.png` | Wave 2: a Banshee in the bedroom |
| `media/07-results.png` | Results: Lockdown Time, rank and streak |

---

## Video script (about 90 seconds)

Record the screen on your phone (or the browser at phone size) playing tonight's post. Speak over it, or use captions.

1. **0:00–0:08** Scroll the Reddit feed to the Shut-In post, the night scene animating. "This is Shut-In, a daily game on Reddit. Every night everyone gets the same haunted house."
2. **0:08–0:25** Tap Play. Board up a door, shove a piece of furniture, place a Lantern and a Bell. "You board up the parlour and place gadgets. Every gadget costs time, so fewer is better."
3. **0:25–0:40** Show the path preview and the ghost badges, then press Lock In. "You can see which ghosts come through each door and where they will go."
4. **0:40–0:55** Wave 1 plays at 2×, beams and bells, a Twin splitting. "Ghosts all behave differently. The Twins split in two when they fall."
5. **0:55–1:05** The grab step: tap two gadgets, Head upstairs. "If the parlour holds, you grab two gadgets and run upstairs."
6. **1:05–1:20** Bedroom: ghosts come up the stairs, the Banshee silences a gadget. "Upstairs they also come up the stairs, and the Banshee silences your gadgets."
7. **1:20–1:30** Results card, then the comment posted under the daily post. "Your time goes on the daily board, your streak becomes your flair, and tomorrow there is a new house."
