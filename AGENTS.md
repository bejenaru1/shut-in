# Notes for AI coding agents (Codex, Claude, etc.)

Shut-In is a daily puzzle game that runs inside Reddit posts (Devvit Web). Read this before changing anything.
For the current design task, follow `docs/DESIGN_UPGRADE.md` step by step.

## Where things are

| Area | Files | Notes |
|---|---|---|
| Game screen (UI, input, HUD, overlays) | `src/client/game.ts`, `src/client/game.html`, `src/client/game.css` | Most design work happens here |
| Drawing the board on canvas | `src/client/lib/render.ts` (`drawScene` and helpers) | Furniture, gadgets, ghosts, ranges, paths, badges, effects |
| Static background (forest, walls, floor, rugs) | `src/client/lib/forest.ts` | Drawn once and cached |
| Feed post (shown inline in the Reddit feed) | `src/client/splash.html`, `splash.ts`, `splash.css`, `lib/nightScene.ts` | Must never trap page scrolling |
| Sound and music | `src/client/lib/sound.ts`, `lib/music.ts` | Generated in code, no audio files |
| Game rules and simulation | `src/shared/game/*` | **Do not change for design work** |
| Server (scores, tries, posts) | `src/server/*` | **Do not change for design work** |

## Hard rules

1. **Don't change game rules.** Don't edit `src/shared/` or `src/server/` during design work. The simulation must stay deterministic: the server replays every night with the same code, and any change there breaks saved scores.
2. **No external files or services in the client.** Reddit blocks requests from the post to other domains. No CDN scripts, no Google Fonts, no remote images. Draw in canvas or use CSS. Use system fonts.
3. **No new npm packages** unless the user agrees first.
4. **Mobile first.** It must work at 375 × 667 (a phone) and look fine on desktop. Tap targets at least 44 × 44 px. No horizontal scrolling.
5. **The feed post must not trap scrolling.** In `splash.*`, don't use `preventDefault` on wheel/touch, don't set `touch-action: none` or `overscroll-behavior: none`, and don't add scroll areas inside it.
6. **Accessibility.** Icon-only buttons need `aria-label`. Keep keyboard focus visible. Respect `prefers-reduced-motion` (see `reduceMotion` in `render.ts`).
7. **Keep the debug hook.** `window.shutinDebug` in `game.ts` (local preview only) is used for automated testing.
8. **Small steps, one commit each.** Work on a git branch, make one step from the plan, check it, commit, then ask the user before the next step.
9. **Keep the voice.** In-game text is short, plain and friendly. No emoji. No marketing words.

## Commands (Windows: use `npm.cmd` / `npx.cmd`, PowerShell blocks the plain versions)

```powershell
npm.cmd run local
```
Local browser preview at http://localhost:5174/game.html and http://localhost:5174/splash.html (no Reddit needed).

```powershell
npx.cmd tsc --build
```
```powershell
npx.cmd eslint "src/**/*.{ts,tsx}"
```
```powershell
npx.cmd vite build
```
```powershell
npm.cmd run simcheck
```
The last one checks the game rules still work (must print `ALL SOLVED`).

```powershell
npx.cmd devvit playtest
```
Runs the game on the test subreddit r/shut_in_nights_dev (needs the user to be logged in).

To put a finished version on the subreddit, upload it and then install it. Upload alone does not change what the subreddit runs:
```powershell
npx.cmd devvit upload
```
```powershell
npx.cmd devvit install shut_in_nights_dev shut-in-nights
```

## Done means

- Type check, lint and build pass, and the sim check prints `ALL SOLVED`.
- Checked in the local preview at phone size (375 px wide) and desktop, in planning, during a night, between waves and on the results screen.
- No console errors.
- One commit for the step, with a clear message.
