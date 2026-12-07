# Shut-In walkthrough clip, version 2: brief

This brief is for remaking `submission/media/Shut-In - Hackathon Walkthrough.mp4`. The new version keeps the old clip's look and its first six chapters, and adds two chapters at the end: the leaderboards, and real players already competing.

Hand this whole file to whoever makes the clip (Codex). Claude polishes the result afterwards.

---

## 1. What the current clip is (keep this style)

- **Format:** 1600 × 900, 24 fps, H.264 video with AAC audio, 72.7 s long, about 4 MB.
- **Layout:**
  - Left half: a dark caption panel with a small "Shut-In" mark at the top left.
  - Below it, a small brass eyebrow label in capitals (for example THE PARLOUR).
  - Then a large serif chapter title, a short brass rule, and the spoken line as a caption.
  - At the bottom, "PARLOUR / BEDROOM" with a progress bar made of segments.
- **Right half:** a phone-sized screen recording of the game, about 560 × 860 px, placed at x 918–1478 and y 20–878.
- **Voice:** a calm male voiceover (pitch about 105 Hz). The captions show the spoken line, split into short pieces. There's a quiet background bed under the voice.
- **Chapters and lines in the current clip** (keep these, re-timed as needed):

| Chapter (eyebrow / title) | Lines |
|---|---|
| A DAILY REDDIT GAME / Shut-In | "That little chair in the middle of the parlour? That's you." "Welcome to Shut-In, a daily haunted-house puzzle for Reddit." "Everyone gets the same house and the same unwelcome guests." |
| THE PARLOUR / Read the room | "Before you lock the doors, take a look at the room." "Open the menu and switch on ghost paths." "Now you can see which entrances lead straight to your chair." |
| THE PARLOUR / Set the trap | "Pick a gadget, then tap a floor tile." "A lantern can cover a stretch of hallway." "A bell can catch several ghosts together." "Every extra gadget adds time to your score, so one good spot matters." |
| WAVE ONE / After dark | "Lock in and watch the plan play out." "The ghosts have to make their way through the room." "If things get close, you've got one flashlight burst for this wave." |
| BETWEEN FLOORS / Take two | "Made it downstairs?" "Pick up to two gadgets to take with you." "Using them again upstairs costs no extra time." "Suddenly that first placement matters twice." |
| WAVE TWO / Up the stairs | "Up here, the ghosts can come through the windows and up the stairs." "Lock in, and see if your second room holds." |
| THE DAILY SCORE / Both floors held | "Survive both floors and you get your Lockdown Time." |

The old clip ends with "A friend gets the very same puzzle. Could they clear it with one fewer gadget? That's tonight's challenge." **Move these lines to the new ending** (see below).

---

## 2. The new version: full script

Target length: **85–95 seconds.** Devpost has no hard limit, but under 2 minutes keeps judges watching.

Timings are a guide. Fit them to the voiceover.

| # | Time | Eyebrow / title | Voiceover (and caption) | On the phone |
|---|---|---|---|---|
| 1 | 0:00–0:10 | A DAILY REDDIT GAME / Shut-In | "That little chair in the middle of the parlour? That's you. Welcome to Shut-In, a daily haunted-house puzzle for Reddit. Everyone gets the same house and the same unwelcome guests." | Parlour at night with ghosts drifting in, then the empty parlour in planning. |
| 2 | 0:10–0:18 | THE PARLOUR / Read the room | Same three lines as the current clip. | Open the menu (☰), switch on **Ghost paths**, close the menu, and show the dotted paths to the chair. |
| 3 | 0:18–0:31 | THE PARLOUR / Set the trap | Same four lines as the current clip. | Pick Lantern and place it, show its range. Pick Bell and place it. Show the time cost growing on the **Lock In** button. |
| 4 | 0:31–0:41 | WAVE ONE / After dark | Same three lines. | Tap Lock In. Ghosts enter and get laid to rest. Show the flashlight button. |
| 5 | 0:41–0:51 | BETWEEN FLOORS / Take two | Same four lines. | The grab screen: tap two gadgets, then **Head upstairs**. |
| 6 | 0:51–0:59 | WAVE TWO / Up the stairs | Same two lines. | The bedroom: place the carried gadgets, then Lock In. Ghosts come through the windows and the stairwell. |
| 7 | 0:59–1:04 | THE DAILY SCORE / Both floors held | "Survive both floors and you get your Lockdown Time." | The results card with the big time and the rank line ("Rank #N of N"). |
| 8 **new** | 1:04–1:16 | THE LEADERBOARD / Climb the board | "Your time is saved the moment you survive." "Tonight's top fifty is one tap away, right from the post." "All time keeps every player's best night." | 1) Tap **Leaderboard** on the results card. The **This night** list fills with real players, with your row highlighted. 2) Tap **All time**: names, times and "Night #N · date". 3) Optional: back in the feed, tap the **Leaderboard** button next to "Play tonight's house" to show it works without playing. |
| 9 **new** | 1:16–1:22 | HALL OF FAME / Pinned for good | "And the fastest times ever stay pinned at the top of the subreddit." | The subreddit front page with the pinned **Shut-In Hall of Fame** post: its top three, then tap **See the top 50**. |
| 10 **new** | 1:22–1:32 | ALREADY PLAYING / Every night | "Players are already racing each other every night." "A friend gets the very same puzzle. Could they clear it with one fewer gadget?" "A new house opens every midnight. That's tonight's challenge." | The daily post in the feed, showing the line "N survived · fastest: u/name, time". Then a slow push in on a full leaderboard. End on the feed card or the Hall of Fame. |

**Optional extra line for chapter 8 or 10**, only if it's true when you record:
"Missed a night? Old houses still count, marked late."
Show an old post's feed card saying "This night is over. Times set now still count, tagged late." and a **late** tag on a leaderboard row.

### Only claim what's true

- Say "players are already racing each other" only once the leaderboard really has several people on it. If you add real numbers ("twelve players last night"), take them from the screen you recorded. Don't round up.
- If only a few friends have played by recording day, use this fallback line for chapter 10 instead: "Friends are already trading times on the board."

---

## 3. What to record, and where

The local preview (`npm.cmd run local`) only ever has one player, so **record the leaderboard chapters on Reddit**, on r/shut_in_nights_dev, after friends have played.

1. **Populate the boards first.**
   - Have 6–10 friends each finish **today's post** while logged in. More names make the board look alive.
   - A few can also play an older post so late tags appear (optional).
2. **Get their OK.** Usernames will be visible in the video. Ask the friends whether that's fine, or blur any name that isn't.
3. **Chapters 1–7:** reuse the old footage if it still matches the game. It does: nothing in planning, waves or grab changed. Re-record only the results card, which now has a **Leaderboard** button.
4. **Chapters 8–10:** record a phone-sized browser window on Reddit:
   - in Chrome DevTools, use device mode at 375 × 667 or similar;
   - or record a real phone screen.
   - Crop to the same phone frame as the rest of the clip.
5. **Feed shots:** use the Reddit feed of r/shut_in_nights_dev. Show today's post with its two buttons, the pinned Hall of Fame post, and the Leaderboard button opening the board.
6. **Don't show anything private:** no browser bookmarks, account menus, email or notifications. Use a clean browser profile or crop tightly.

---

## 4. Voice

- The original voice should stay the same throughout. Use whatever made the first version: the same voice, speed and loudness.
- If that voice can't be matched, **re-voice the whole clip** with one voice. Don't mix two voices.
- Pace: calm, around 150 words a minute, with a short pause before each chapter title.
- Loudness: voice at about −16 LUFS overall. Keep the background bed 18–20 dB under the voice.

---

## 5. Captions and the caption panel

- Same fonts and colours as the current clip:
  - serif titles in warm paper white;
  - brass (#f4cb82) eyebrows and rules;
  - grey-white captions on the dark navy panel (#1b2331 to #0d121c).
- Captions follow the voice, one short phrase at a time. No emoji. Keep the game's plain, friendly wording.
- The bottom progress bar gets more segments for the new chapters. Change the bottom label from "PARLOUR / BEDROOM" to "PARLOUR / BEDROOM / LEADERBOARD", or keep it and just fill the bar.

---

## 6. Export

- 1600 × 900 (or 1920 × 1080), 24 or 30 fps, H.264 MP4 with AAC audio.
- Save it as `submission/media/Shut-In - Hackathon Walkthrough v2.mp4`. Keep the old file until v2 is approved.
- Don't upload it anywhere. Claude reviews it first, then you replace the video on YouTube yourself.

---

## 7. What's new in the game since the old clip (for reference)

- **Leaderboard on the results card:** a button opens the night's top 50 and an All time tab.
- **Leaderboard on the feed card:** a second button next to "Play tonight's house" opens tonight's top 50 straight from the feed.
- **Hall of Fame post:** pinned at the top of the subreddit. It shows the all-time top three in the feed and opens the top 50.
- **All time board:** one row per player, with their best time and the night they set it.
- **Late times:** old posts can still be played with 3 tries. Their times count, tagged "late", and don't add to streaks.
- **Feed card line:** "N survived · fastest: u/name, time".
