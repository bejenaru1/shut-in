# Setting up r/shut_in_nights_dev for the judges

The judges score the game from the demo post, so the subreddit around it should explain itself. Everything below is ready to paste. Nothing here has been posted yet.

Keep the subreddit under 200 members. The app is uploaded but not published, and Reddit only lets unpublished apps run in small subreddits.

## 1. Community settings (Mod Tools → General settings)

- Type: **Public** (judges must be able to open the demo post without an invite)
- Display name: `Shut-In`
- Description (max 500 characters):

> Shut-In is a daily game for Reddit. Every night everyone gets the same old two-storey house. Board up the parlour, survive the first wave, grab your gadgets and hold the bedroom upstairs. Your score is how long the night takes plus a time cost for every gadget you use, so lower is better. Three tries a night, a new house at midnight UTC.

## 2. Look and feel (Mod Tools → Community appearance)

- Banner: `submission/media/subreddit-banner-1920x384.png`
- Colours: background `#151c2a`, highlight `#e7bd78` (same as the game panel)
- Icon: a crop of the lit window or a ghost from the banner works well, square, 256 × 256

## 3. Post flair (Mod Tools → Post flair)

| Flair | Who can use it | What it's for |
|---|---|---|
| Tonight's house | Mods only | The daily game post the app creates |
| Strategy | Everyone | Setups and tips (best setups in spoiler tags) |
| Feedback | Everyone | Ideas and what felt off |
| Bug | Everyone | Something broke |
| Screenshot | Everyone | A night worth showing |

## 4. User flair (Mod Tools → User flair)

Turn user flair **on** and let users see it. The app sets streak flair by itself after a night is played:
Candle (1+ nights), Lantern (3+), Lighthouse (7+), Dawn (14+).

## 5. Rules (Mod Tools → Rules)

1. **Be kind.** Everyone is learning the house at the same time.
2. **Spoilers for tonight's best setup.** Put exact setups for tonight's house in spoiler tags, like `>!lantern next to the stairs!<`. Older houses are fine to discuss openly.
3. **Use the right flair.** Bugs and feedback are very welcome, flair them so they can be found.
4. **No self-promotion or spam.**

## 6. Pinned post

Post it as yourself with the flair "Strategy" (or no flair), then pin it (⋯ → Pin post, slot 1). Keep tonight's game post in slot 2, so the newest night is always at the top.

**Title:** How to play Shut-In (start here)

**Body:**

> Every night there is a new house, and everyone in the subreddit gets the same one. Ghosts come in through the doors and windows, and your job is to keep them away from you until dawn.
>
> **The night has two waves.**
>
> 1. First you hold the parlour, sitting in your armchair. Board up doors and windows with planks, shove or break furniture, and place gadgets.
> 2. If the parlour holds, you can grab up to 2 of the gadgets you placed and carry them upstairs.
> 3. Then you hold the bedroom. Ghosts come through the windows here and also up the stairs, which you can board up too.
>
> **Gadgets**
>
> - Lantern (+15 s): a steady beam at one ghost
> - Bell (+12 s): chimes at every ghost nearby
> - Salt Bowl (+8 s): ghosts move and break things at half speed
>
> Your bag holds a few gadgets for the whole night (usually 4). Carried gadgets cost nothing extra upstairs.
>
> **Score**
>
> Your Lockdown Time is how long both waves take plus the time cost of every gadget you used. Lower is better. You get 3 tries a night and your best one counts.
>
> **Ghosts to watch for**
>
> - Wisp: the usual visitor
> - Poltergeist: slow, tough, tears through barricades
> - Shade: fast, glides over furniture but can't get past planks
> - Banshee: her wail silences gadgets near her for a moment
> - Twins: split into two quick Wisplings when they fall
>
> Each weekday has a twist (Power Cut, Minimalist, Moving Day, Shade Swarm and more), and on Sundays the Master of the House shows up.
>
> New here? Open tonight's post and choose **Warm up on an easy night** for a short unranked lesson. Older posts stay playable as unranked archive nights.
>
> Post your result from the results screen, it goes under the pinned comment of tonight's post. Bugs and ideas are very welcome, use the Bug or Feedback flair.

## 7. Before you submit

- [ ] Tonight's post exists. If not: subreddit ⋯ menu → **Post tonight's Shut-In room**.
- [ ] Open the demo post in a private window (logged out). It should load and play unranked.
- [ ] The pinned "How to play" post is in slot 1.
- [ ] At least 2–3 older daily posts exist, so judges can try more than one house.
- [ ] Copy the demo post link for Devpost (open the post, copy the address bar).
