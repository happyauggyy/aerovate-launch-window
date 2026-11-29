# How Launch Window works (a walkthrough for a complete beginner)

Read this from top to bottom with the code open next to it. By the end you should be able
to explain any part of the game to a reviewer.

---

## 1. The three languages of a web page

| File type | Job | Analogy |
|---|---|---|
| **HTML** (`index.html`) | What is on the page: buttons, text, the drawing area | The skeleton |
| **CSS** (`css/style.css`) | How it looks: colours, sizes, layout | The clothes |
| **JavaScript** (`js/*.js`) | What it does: reacts to keys, moves the rocket | The brain and muscles |

The browser reads `index.html` first. At the bottom of that file, `<script>` tags load the
JavaScript files **in order**. The order matters because later files use things defined in
earlier ones. For example, `main.js` uses `PARTS` from `parts.js`.

---

## 2. The big idea: a game is a loop

Every game does the same three things, about 60 times a second:

```
1. read input     (which keys are held?)
2. update         (move the rocket using physics)
3. draw           (paint the new picture)
```

In our code that loop is the `loop()` function at the bottom of `js/main.js`.
`requestAnimationFrame(loop)` asks the browser to "call `loop` again just before the next
screen refresh". That's what keeps the game running.

**`dt` (delta time)** is the number of seconds since the last frame, usually about 0.016.
We multiply movement by `dt`, so the game runs at the same speed on a slow laptop and a
fast one.

---

## 3. File by file

### `js/parts.js`: the numbers
- `PARTS` is an **object** (a labelled box of values) holding the lists of engines, fins and noses.
- `RULES` holds the game settings: budget, gravity, the 100 km target, the Max-Q limit and so on.
- `summarizeBuild(build)` takes your choices, like `{ engine: "comet", tanks: 3, ... }`, and works out:
  - **mass** = payload + engine + fins + nose + tanks + fuel
  - **TWR** = thrust ÷ (mass × gravity). Below 1, the rocket can't lift off.
  - **Δv** = exhaust speed × ln(full mass ÷ empty mass). This is the **Tsiolkovsky rocket equation**.

> If someone asks *"How would you make the game easier?"*, the answer is: change the
> numbers in `parts.js`, for example a bigger `budget` or a higher `maxQ`. No logic needs to change.

### `js/physics.js`: Newton's laws
`stepRocket()` moves the rocket forward by a tiny slice of time. Step by step:
1. **Controls:** change the tilt angle and the throttle based on the keys you're holding.
   - Up to `safeTilt` (40°) steering is fast. Past that, holding the key keeps tipping the rocket slowly (`oversteerRate`). This is **oversteering**.
   - Past `criticalTilt()` (60°, plus up to 20° more with fins) `r.lostControl` becomes `true`. From then on the controls are ignored and the angle swings toward 180° (nose pointing down). The engine now pushes the rocket **toward** the ground.
2. **Engine:** if there's fuel, thrust = engine power × throttle, and some fuel gets used up.
3. **Drag:** air density falls with altitude (`airDensity`). Then
   `q = ½ × density × speed²` is the **dynamic pressure**, and drag = q × Cd × area.
4. **Sum the forces:** thrust (pointing where the rocket points) + drag (against the motion) + gravity (down).
5. **Newton's 2nd law:** acceleration = force ÷ mass. Acceleration changes velocity, and velocity changes position.
6. **Max-Q:** if `q` is above the limit, the function returns how far over it went. `main.js` turns that into hull damage.

There's **no drawing code** here on purpose, which is why `tests/physics.test.js` can test it without a browser.

### `js/hazards.js`: things to dodge
- `HAZARD_BANDS` says which hazard lives at which altitude.
- `updateHazards()` creates new hazards a bit **above** the rocket so they scroll into view,
  moves them sideways, and deletes the ones far **below** so memory doesn't fill up.

### `js/render.js`: drawing
- The world is in **metres** and the screen is in **pixels**. `toScreen(x, y)` converts between them.
- The **camera** follows the rocket and zooms out as it speeds up (`updateCamera`), so you can
  see danger coming sooner.
- The sky colour blends from blue to black as altitude rises (`skyAt`). Stars fade in above 12 km.
- Everything is drawn with Canvas commands like `fillRect`, `arc`, `moveTo`/`lineTo`. There are no image files.

### `js/audio.js`: sound
Uses the **Web Audio API** to generate sound from maths. The engine roar is random noise
through a low-pass filter. The beeps are oscillators. Browsers only allow sound after a
click or key press, which is why `Sound.init()` is called from input handlers.

### `js/main.js`: the brain
- `state` holds **everything that changes** while playing: the current phase, the rocket, hull, score data and so on.
- **Phases** (a "state machine"): `title → build → countdown → flight → result`. `setPhase()`
  shows the right screen for each one and hides the rest.
- **Input:** `keydown` and `keyup` events set flags in `held`. Touch buttons set the same flags,
  so the physics doesn't care whether you used a keyboard or a phone.
- `updateFlight()` runs physics in small fixed steps, checks collisions, shows the Max-Q warning,
  and decides when the flight ends (success, destroyed, out of fuel, or crashed).
- **Collisions** are checked in screen pixels (`checkCollisions`), so a hit matches what you see.
- **Oversteer crash:** when `lostControl` is true, `updateFlight()` waits until the rocket hits the ground (or 10 seconds pass), triggers the explosion, and ends with the `"oversteer"` outcome.
- `computeScore()` and `endFlight()` fill in the result screen. The best score is saved in `localStorage`.

---

## 4. Questions a reviewer might ask (and good answers)

**Why plain JavaScript and no framework?**
The game is one screen with a canvas. A framework like React adds setup and size without
helping much here. Plain JS also means anyone can open `index.html` and play.

**What's the game loop?**
`requestAnimationFrame` calls `loop()` about 60 times a second. Each call reads input,
updates physics by `dt` seconds, and redraws.

**Why do you split physics into small steps?**
If the frame rate drops, one big jump could skip through a hazard or make the maths
unstable. Steps of at most 1/60 of a second keep it accurate.

**How did you balance the game?**
I simulated every affordable build. I made sure the cheapest builds fail, a balanced build
succeeds, and the strongest engine overloads Max-Q unless you throttle down. That's what
forces the interesting decisions.

**What's Max-Q?**
Maximum dynamic pressure, q = ½ρv². It's the point in a launch when the air pushes hardest
on the rocket. Real rockets throttle down through it, and so does the player here.

**How does oversteering work?**
Steering normally stops at a safe 40° lean. If you keep holding the key, the rocket keeps tipping and a warning flashes. Past a critical angle (60°, more with bigger fins) a flag called `lostControl` turns on. The physics then ignores your input and rotates the rocket nose-down, so the engine drives it into the ground. Letting go before that lets the fins straighten it out. It copies a real effect: once a rocket is far enough sideways in thick air, aerodynamic forces flip it over.

**How did you make sure oversteer isn't unfair?**
The random wobble of a finless rocket can never push it past the safe lean. Only holding the key can. I also checked in the simulator that a player who reacts to the warning almost never crashes this way.

**How is the best score saved?**
With `localStorage`, which is wrapped in `try/catch` because some private-browsing modes block it.

**What would you add next?**
Multi-stage rockets, an orbit mode, a mission list (for example "reach 50 km with no fins"),
and an online leaderboard.

**What's a limitation?**
It's a 2D simplified model. Time is sped up 2.5x and hazards are arcade elements.

---

## 5. Try these changes yourself (best way to learn)

1. In `parts.js`, change `budget: 1000` to `budget: 2000`, save, and refresh the page. Now you can afford anything.
2. In `parts.js`, change `gravity: 9.81` to `gravity: 3.71`. That's Mars gravity. How fast do you reach space now?
3. In `render.js`, find the `SKY` list and change the colours. You get a different planet.
4. In `hazards.js`, change the bird `spacing: 450` to `150`, and the bird zone gets crowded.

Undo each change after trying it. If something breaks, press `F12` in the browser and read the red error in the **Console** tab.
