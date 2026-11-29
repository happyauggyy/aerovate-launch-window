# Aerovate: Launch Window

**Applicant:** Augustya S Gautam · **Registration no.:** 26BCE3053
**Task:** Task 3: Build an event-themed game (theme: **Aerovate**, VIT-Stellar's rocket-building workshop)
**Live demo:** https://happyauggyy.github.io/aerovate-launch-window/

A browser game where you **design a rocket on a budget, then fly it to the edge of space**.
You choose an engine, fuel tanks, fins and a nose cone, then launch. On the way up you
steer without **oversteering**, manage the throttle through **Max-Q** (the moment when air pressure on the rocket peaks),
ride out the jet stream, and dodge birds, weather balloons and space debris. Cross the
**Kármán line at 100 km** to win.

![Rocket builder](docs/screenshots/builder.png)

## Why it fits Aerovate

Aerovate is about building, simulating and launching rockets, so the game copies that
cycle: **build → simulate → launch → learn → rebuild**. The physics uses real rocketry ideas:

| Real concept | Where it shows up in the game |
|---|---|
| Thrust-to-weight ratio (TWR) | The builder shows it live. Below 1, the rocket can't leave the pad. |
| Tsiolkovsky rocket equation (Δv) | The builder shows how much speed your fuel can give you. |
| Drag and nose-cone shape | An ogive cone has about half the drag of a blunt cap. |
| Max-Q (dynamic pressure, q = ½ρv²) | Going too fast in thick air damages the hull, so you have to throttle down. |
| Thinning atmosphere | Air density falls with altitude, so drag fades and the sky turns black. |
| Fins and stability | Without fins the rocket wobbles in thick air and gets pushed around by wind. |
| Loss of control (oversteer) | Lean past 40° and the rocket keeps tipping. Past 60° (up to 80° with large fins) it flips, noses down and crashes into the Earth. |
| Jet stream | Strong sideways winds between 8 and 14 km. |
| RCS thrusters | Small side jets let you steer even after the main engine burns out. |
| Kármán line | The internationally used edge of space, 100 km up. |

## How to play

| Action | Keyboard | Phone/tablet |
|---|---|---|
| Steer | `←` `→` or `A` `D` | ◀ ▶ buttons |
| Throttle up/down | `↑` `↓` or `W` `S` | + − buttons |
| Full throttle / engine off | `Z` / `X` | n/a |
| Pause | `P` or `Esc` | II button |
| Mute | `M` | ♪ button |
| Restart flight | `R` | "Fly again" |

**Objective:** reach 100 km before the hull breaks or the fuel runs out, without oversteering.
**Oversteer:** holding a steering key tips the rocket to a safe 40° lean. Keep holding and it keeps tipping, while **OVERSTEER!** flashes and the *Lean* readout turns red. Let go and the fins straighten it out. Hold too long and the rocket loses control, flips over and dives into the ground.
**Feedback:** the HUD shows altitude, speed, hull hearts, wind, and bars for fuel, throttle, steering gas and air stress.
A progress bar tracks how close you are to 100 km. Warning arrows at the top of the screen show hazards that are coming up.
**Scoring:** 1 point per 100 m climbed. Reaching space adds +1000, +250 per hull point left, and +10 per % of fuel left.
**Stars:** ★ reach space · ★ no hull damage · ★ finish with at least 15% fuel. Your best score is saved in your browser.
**Replay:** "Fly again" relaunches the same rocket. "Change rocket" goes back to the builder.

## Screenshots

| Lift-off through the bird zone | Jet stream and Max-Q | Dodging space debris |
|---|---|---|
| ![](docs/screenshots/flight-birds.png) | ![](docs/screenshots/flight-jetstream.png) | ![](docs/screenshots/flight-debris.png) |

| Kármán line | Result screen | Phone |
|---|---|---|
| ![](docs/screenshots/flight-karman-line.png) | ![](docs/screenshots/result.png) | ![](docs/screenshots/phone.png) |

| Oversteer warning | Lost control, diving to Earth | Oversteer crash result |
|---|---|---|
| ![](docs/screenshots/flight-oversteer-warning.png) | ![](docs/screenshots/flight-lost-control.png) | ![](docs/screenshots/result-oversteer.png) |

## Technology

- **HTML, CSS and plain JavaScript.** There's no framework, no build step and nothing to install.
- **HTML5 Canvas** for drawing the game, and the **Web Audio API** for sounds. Every sound is generated in code, so the game uses no audio files.
- **Node.js** (optional) only for running the automated tests.

## Run it

**Option A: just open it.**
Download or clone this repository and double-click `index.html`. It opens in any modern browser (Chrome, Edge, Firefox, Safari).

**Option B: a local web server** (closer to how GitHub Pages serves it):
```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
python -m http.server 8000      # or: npx serve .
# then open http://localhost:8000
```

**Run the tests** (needs Node.js 18 or newer):
```bash
node tests/physics.test.js
```

## Project structure

```
index.html            page layout: canvas, HUD, menus
css/style.css         all styling, including phone layout
js/parts.js           rocket parts and game rules (all the numbers live here)
js/physics.js         forces, drag, Max-Q, motion (no drawing code)
js/hazards.js         birds, balloons and debris: spawning and movement
js/render.js          draws sky, ground, clouds, hazards and the rocket
js/audio.js           sound effects generated with Web Audio
js/main.js            game state, screens, controls, game loop, scoring
tests/physics.test.js automated checks for the physics and hazards
docs/LEARN.md         walkthrough of how the code works
```

## Verification

- **Automated tests:** `node tests/physics.test.js` runs 14 checks (a rocket with TWR below 1 stays on the pad, fuel burns at the right rate, fuel never goes negative, air thins with altitude, the Titan engine overshoots Max-Q at full throttle, fast steering stops at the safe lean, holding steer causes loss of control and the controls stop responding, fins delay the flip, letting go recovers the rocket, hazards spawn and get cleaned up). All 14 pass.
- **Balance testing:** a script simulated every affordable rocket build to check that some builds succeed, some fail, and the most powerful engine needs throttle control. That's why a 5-tank Spark can't lift off and a full-throttle Titan breaks itself.
- **Browser testing:** played through in headless Chromium at desktop size (1280×760) and phone size (390×844), from title to builder to launch to a successful flight and the result screen, with no console errors and no sideways scrolling on the phone. A second browser run held the steering key down to check the full oversteer sequence: warning, then loss of control, then a nose-down dive, a crash and the "Oversteered!" result.
- **Oversteer balance:** in the flight simulator, a player who lets go when the warning flashes almost never oversteers. Only ignoring the warning causes the crash.

## Known limitations

- It's a **simplified 2D model**, not a real flight simulator. The time runs 2.5x faster than real life, the Earth is flat, there's no orbit, and engines are one stage only.
- Hazards are **arcade elements** placed randomly. Real launches don't dodge birds.
- Collisions use simple circle checks, so a near miss can occasionally count as a hit.
- Touch controls are basic press-and-hold buttons. There's no tilt or swipe control.
- The best score is stored only in your own browser (`localStorage`). There's no online leaderboard.
- Sound starts only after your first click or key press, because browsers block sound until then.

## Credits

- All code, graphics (drawn with Canvas shapes) and sounds (generated with Web Audio) were made for this project. No external assets or libraries are used.
- Rocketry concepts come from standard references: NASA Glenn Research Center's "Beginner's Guide to Rockets" covers thrust, drag, stability and the rocket equation.
- Event theme: **Aerovate** by VIT-Stellar.
- Built with help from an AI coding assistant (Claude). I've reviewed all the code and can explain it. `docs/LEARN.md` is my walkthrough of it.
