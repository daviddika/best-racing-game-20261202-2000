# APEX DRIFT — Grand Prix Racing

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/daviddika/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/daviddika/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

APEX DRIFT is an original top-down Grand Prix racer in the browser: six cars with distinct handling and silhouettes, three tracks with memorable shapes, and a field of AI rivals that rubber-bands to keep every race close. All art is drawn in canvas code and all sound is synthesized with WebAudio, so the whole game runs offline from static files with no assets to download and no network requests at all.

## How to play

Open `game/index.html` in a desktop browser, or serve the repo locally with `node --experimental-strip-types serve.ts` and visit `http://localhost:8080/`.

**Controls:** W / ↑ throttle, S / ↓ brake, A / D steer, Space drift (handbrake), P pause, M mute, R restart, Enter confirm, Esc back. Mouse works on every menu.

**The three modes:** Grand Prix runs all three tracks back to back for championship points (10-8-6-4-2-1). Single Race is one track, six cars, three laps. Time Trial is just you and the clock, chasing your best lap.

**The three tracks:** Sunset Oval is fast and flowing with one kink — brake late, carry speed. Harbor Switchbacks is tight S-curves and hairpins where handling beats horsepower. Summit Ridge mixes long straights with sweeping bends and one big hairpin. Every track also runs in reverse.

**The six cars:** Comet (balanced all-rounder), Vortex (high grip, carves corners), Falcon (long-nose speedster), Badger (sturdy, punchy out of slow corners), Nova (drifty and playful), Titan (wide and stable). Each has its own top speed, acceleration, braking, grip and silhouette.

**Race craft:** brake early for corners, drift (Space + hard steer) to rotate the car through tight bends, stay on the asphalt — off-track running scrubs half your speed. The live standings tower, minimap and lap/speed readouts keep the whole race in view, and the countdown, GO! flash, FINAL LAP banner and WRONG WAY warning keep the starts honest.

**Screenshots:** `screenshots/` holds four staged frames from real play — title over the starting grid, mid-race on Sunset Oval just past the checkered line with rivals chasing, the Harbor Switchbacks, and the full results table — each one produced by playing the actual game rules forward from a seeded world (see `game/src/shots.js`).
