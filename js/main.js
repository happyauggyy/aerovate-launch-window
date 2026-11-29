/*
 * main.js — the game's "brain".
 *
 * It owns the game state, switches between screens
 * (title -> build -> countdown -> flight -> result),
 * reads the keyboard and touch buttons, and runs the game loop.
 */

// ---------- Small helpers ----------
const $ = (id) => document.getElementById(id);
const show = (el, visible) => { el.hidden = !visible; };

function loadBest() {
  try { return Number(localStorage.getItem("aerovate-best")) || 0; } catch { return 0; }
}
function saveBest(score) {
  try { localStorage.setItem("aerovate-best", String(score)); } catch { /* private mode: skip */ }
}

// ---------- Game state: everything that changes while playing ----------
const state = {
  phase: "title",           // "title" | "build" | "countdown" | "flight" | "result"
  build: { engine: "comet", tanks: 3, fins: "small", nose: "blunt" },
  summary: null,
  rocket: null,
  hazards: null,
  time: 0,                  // simulated seconds since launch
  hull: RULES.hull,
  stress: 0,                // Max-Q overstress building up toward losing a hull point
  invulnerable: 0,          // seconds of safety after a hit
  shake: 0,                 // screen-shake strength
  maxAlt: 0,
  countdown: 0,
  paused: false,
  exploded: false,
  explodeTime: 0,
  crashOutcome: "destroyed", // why the explosion happened: "destroyed" (hull) or "oversteer"
  tumbleTime: 0,            // real seconds spent out of control after oversteering
  warnTimer: 0,
  best: loadBest(),
};

// ---------- Input: which controls are held down right now ----------
const held = { left: false, right: false, up: false, down: false };
const KEYMAP = {
  ArrowLeft: "left", a: "left", A: "left",
  ArrowRight: "right", d: "right", D: "right",
  ArrowUp: "up", w: "up", W: "up",
  ArrowDown: "down", s: "down", S: "down",
};

window.addEventListener("keydown", (e) => {
  Sound.init();
  if (KEYMAP[e.key]) {
    held[KEYMAP[e.key]] = true;
    if (state.phase === "flight" || state.phase === "countdown") e.preventDefault();
  }
  const k = e.key.toLowerCase();
  if (state.phase === "flight" && state.rocket) {
    if (k === "z") state.rocket.throttle = 1;
    if (k === "x") state.rocket.throttle = 0;
  }
  if ((k === "p" || e.key === "Escape") && (state.phase === "flight" || state.phase === "countdown")) togglePause();
  if (k === "m") toggleMute();
  if (k === "r" && (state.phase === "flight" || state.phase === "result")) startCountdown();
});
window.addEventListener("keyup", (e) => { if (KEYMAP[e.key]) held[KEYMAP[e.key]] = false; });

// Lose focus (switch tab) while flying -> pause automatically.
window.addEventListener("blur", () => { if (state.phase === "flight" && !state.paused) togglePause(); });

// Touch buttons: press and hold works like holding a key.
document.querySelectorAll("#touch button").forEach((btn) => {
  const key = btn.dataset.key;
  const press = (down) => (e) => {
    e.preventDefault();
    Sound.init();
    held[key] = down;
    btn.classList.toggle("active", down);
  };
  btn.addEventListener("pointerdown", press(true));
  btn.addEventListener("pointerup", press(false));
  btn.addEventListener("pointercancel", press(false));
  btn.addEventListener("pointerleave", press(false));
});
const isTouch = window.matchMedia("(pointer: coarse)").matches;

// ---------- Screens ----------
function setPhase(phase) {
  state.phase = phase;
  show($("screen-title"), phase === "title");
  show($("screen-build"), phase === "build");
  show($("screen-result"), phase === "result");
  show($("hud"), phase === "flight" || phase === "countdown");
  show($("touch"), isTouch && (phase === "flight" || phase === "countdown"));
  show($("screen-pause"), false);
  if (phase !== "flight") Sound.setEngine(0);
}

function setMessage(text, danger = false) {
  const el = $("message");
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle("danger", danger);
}

// ---------- Builder screen ----------
function makeChoices(containerId, group, options, describe) {
  const box = $(containerId);
  box.innerHTML = "";
  for (const opt of options) {
    const label = document.createElement("label");
    label.className = "choice";
    label.innerHTML = `<input type="radio" name="${group}" value="${opt.id}">
      <span><b>${opt.name}</b>${describe(opt)}</span>`;
    const input = label.querySelector("input");
    input.checked = state.build[group] === opt.id;
    input.addEventListener("change", () => { state.build[group] = opt.id; refreshBuild(); });
    box.appendChild(label);
  }
}

function setupBuilder() {
  makeChoices("opt-engine", "engine", PARTS.engines,
    (e) => `${e.thrust / 1000} kN thrust · ${e.mass} kg<br>${e.cost} credits<br><em>${e.blurb}</em>`);
  makeChoices("opt-fins", "fins", PARTS.fins,
    (f) => `${f.cost} credits<br>${f.id === "none" ? "Wobbles in thick air" : "Steadier, resists wind"}`);
  makeChoices("opt-nose", "nose", PARTS.noses,
    (n) => `Drag coefficient ${n.cd}<br>${n.cost} credits`);

  $("tank-minus").addEventListener("click", () => changeTanks(-1));
  $("tank-plus").addEventListener("click", () => changeTanks(+1));
}

function changeTanks(delta) {
  state.build.tanks = Math.max(PARTS.tank.min, Math.min(PARTS.tank.max, state.build.tanks + delta));
  refreshBuild();
}

/* Recalculate and show the stats whenever a part changes. */
function refreshBuild() {
  const s = summarizeBuild(state.build);
  state.summary = s;
  $("tank-count").textContent = state.build.tanks;
  $("tank-minus").disabled = state.build.tanks <= PARTS.tank.min;
  $("tank-plus").disabled = state.build.tanks >= PARTS.tank.max;

  const overBudget = s.cost > RULES.budget;
  const tooHeavy = s.twr <= 1;
  $("st-cost").innerHTML = `<span class="${overBudget ? "bad" : ""}">${s.cost}</span> / ${RULES.budget}`;
  $("st-mass").textContent = `${Math.round(s.wetMass)} kg`;
  $("st-twr").innerHTML = `<span class="${tooHeavy ? "bad" : s.twr > 2.6 ? "" : "good"}">${s.twr.toFixed(2)}</span>`;
  $("st-dv").textContent = `${Math.round(s.deltaV)} m/s`;
  $("st-burn").textContent = `${Math.round(s.burnTime)} s`;

  let warning = "";
  if (overBudget) warning = "Over budget! Remove some parts.";
  else if (tooHeavy) warning = "Too heavy: thrust must beat weight (above 1) to lift off.";
  else if (s.twr > 2.6) warning = "Very powerful: expect Max-Q warnings. Use the throttle!";
  $("st-warning").textContent = warning;
  $("btn-launch").disabled = overBudget || tooHeavy;
  drawPreview();
}

/* Draw the rocket on the small preview canvas using the main renderer's code. */
function drawPreview() {
  const c = $("preview");
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, c.width, c.height);
  const realCtx = Renderer.ctx;
  Renderer.ctx = ctx;           // borrow the renderer, pointed at the preview
  ctx.save();
  ctx.scale(1.8, 1.8);
  Renderer.drawRocket(c.width / 3.6, c.height / 1.8 - 20, { angle: 0, launched: false }, state.build);
  ctx.restore();
  Renderer.ctx = realCtx;
}

// ---------- Flight ----------
function startCountdown() {
  state.summary = summarizeBuild(state.build);
  state.rocket = createRocket(state.summary, RULES);
  state.hazards = createHazardField();
  state.time = 0;
  state.hull = RULES.hull;
  state.stress = 0;
  state.invulnerable = 0;
  state.shake = 0;
  state.maxAlt = 0;
  state.exploded = false;
  state.explodeTime = 0;
  state.crashOutcome = "destroyed";
  state.tumbleTime = 0;
  state.paused = false;
  state.countdown = 3;
  Renderer.particles = [];
  Renderer.camera.metresTall = 400;
  Renderer.updateCamera(state.rocket, 1);
  setPhase("countdown");
  Sound.countdown();
}

function togglePause() {
  state.paused = !state.paused;
  show($("screen-pause"), state.paused);
  if (state.paused) Sound.setEngine(0);
}

function toggleMute() {
  const muted = Sound.toggleMute();
  $("btn-mute").textContent = muted ? "✕" : "♪";
  $("btn-mute").setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
}

function damage() {
  state.hull -= 1;
  state.shake = 1;
  Sound.hit();
  if (state.hull <= 0 && !state.exploded) {
    state.exploded = true;
    state.explodeTime = 0;
    Sound.fail();
  }
}

/* Has the rocket touched a hazard? Checked in screen pixels, matching what you see. */
function checkCollisions() {
  if (state.invulnerable > 0 || state.exploded) return;
  const r = state.rocket;
  const rad = (r.angle * Math.PI) / 180;
  const rs = Renderer.toScreen(r.x, r.y);
  // Centre of the rocket body, ~25 px up from the engine along its tilt.
  const cx = rs.x + Math.sin(rad) * 25;
  const cy = rs.y - Math.cos(rad) * 25;
  for (const h of state.hazards.list) {
    const hs = Renderer.toScreen(h.x, h.y);
    if (Math.hypot(hs.x - cx, hs.y - cy) < h.size * 0.8 + 12) {
      h.dead = true;
      state.invulnerable = 1.2;
      damage();
      return;
    }
  }
}

/* Run physics for one frame. realDt = real seconds since the last frame. */
function updateFlight(realDt) {
  const r = state.rocket;
  const input = {
    steer: (held.right ? 1 : 0) - (held.left ? 1 : 0),
    throttleChange: (held.up ? 1 : 0) - (held.down ? 1 : 0),
  };

  // Small fixed steps keep the physics stable even if the frame rate drops.
  let remaining = realDt * RULES.timeScale;
  while (remaining > 0) {
    const dt = Math.min(remaining, 1 / 60);
    remaining -= dt;
    const over = state.exploded ? 0 : stepRocket(r, input, dt, state.time, RULES);
    state.time += dt;
    state.stress += over * dt;
    if (state.stress >= RULES.stressPerHull) {
      state.stress -= RULES.stressPerHull;
      damage();
    }
    updateHazards(state.hazards, r, Renderer.camera.metresTall * 1.6, dt);
  }
  state.maxAlt = Math.max(state.maxAlt, r.y);

  // Effects that run in real time
  state.invulnerable = Math.max(0, state.invulnerable - realDt);
  state.shake = Math.max(0, state.shake - realDt * 2.5);
  const burning = r.fuel > 0 && r.throttle > 0 && !state.exploded;
  Sound.setEngine(burning ? r.throttle : 0);
  if (burning && Math.random() < 0.8) Renderer.emitSmoke(r);
  for (const p of Renderer.particles) p.life -= realDt * 0.8;
  Renderer.particles = Renderer.particles.filter((p) => p.life > 0);
  Renderer.updateCamera(r, realDt);
  checkCollisions();

  // Warnings: oversteering and Max-Q
  const nearMaxQ = r.q > RULES.maxQ * 0.85;
  const oversteering = !r.lostControl && Math.abs(r.angle) > RULES.safeTilt;
  state.warnTimer -= realDt;
  if ((nearMaxQ || oversteering || r.lostControl) && state.warnTimer <= 0 && !state.exploded) {
    Sound.warning();
    state.warnTimer = r.lostControl ? 0.2 : 0.4;
  }
  if (state.exploded) setMessage("");
  else if (r.lostControl) setMessage("LOST CONTROL! Falling to Earth", true);
  else if (oversteering) setMessage("OVERSTEER! Let go of the steering", true);
  else if (nearMaxQ) setMessage("MAX-Q! Throttle down", true);
  else if (r.fuel <= 0 && r.vy > 0) setMessage("Engine out: coasting…");
  else setMessage("");

  // How does the flight end?
  if (r.lostControl && !state.exploded) {
    state.tumbleTime += realDt;
    // It hits the ground, or (if it flipped very high up) we stop waiting after 10 seconds.
    if (r.y <= 0 || state.tumbleTime > 10) {
      state.exploded = true;
      state.explodeTime = 0;
      state.crashOutcome = "oversteer";
      state.shake = 1;
      Sound.hit();
      Sound.fail();
    }
  }
  if (state.exploded) {
    state.explodeTime += realDt;
    if (state.explodeTime > 1.2) endFlight(state.crashOutcome);
  } else if (r.lostControl) {
    // Out of control: keep falling until the crash above.
  } else if (r.y >= RULES.targetAltitude) {
    endFlight("success");
  } else if (r.fuel <= 0 && r.vy < 0) {
    endFlight("apogee");
  } else if (r.y <= 0 && state.maxAlt > 5 && r.vy <= 0) {
    endFlight("crashed");
  }
}

// ---------- Scoring and results ----------
function computeScore(outcome) {
  const r = state.rocket;
  const fuelPct = Math.round((r.fuel / state.summary.fuel) * 100);
  let score = Math.round(Math.min(state.maxAlt, RULES.targetAltitude) / 100); // up to 1000
  let stars = 0;
  if (outcome === "success") {
    score += 1000 + state.hull * 250 + fuelPct * 10;
    stars = 1 + (state.hull === RULES.hull ? 1 : 0) + (fuelPct >= 15 ? 1 : 0);
  }
  return { score, stars, fuelPct };
}

function tipFor(outcome) {
  const s = state.summary;
  if (outcome === "success") return state.hull < RULES.hull
    ? "Tip: keep all your hull points for an extra star. Throttle down during Max-Q and dodge earlier."
    : "Tip: finish with 15% or more fuel left for the third star. Try a lighter, slipperier build.";
  if (outcome === "destroyed") return s.twr > 2.6
    ? "Tip: a powerful engine pushes you too fast in thick air. Hold ↓ when Max-Q flashes."
    : "Tip: watch the warning arrows at the top of the screen and steer early.";
  if (outcome === "oversteer") return s.fins.id === "large"
    ? "Tip: tap the steering instead of holding it. When OVERSTEER flashes, let go and the rocket straightens."
    : "Tip: when OVERSTEER flashes, let go of the steering. Bigger fins give you more time before it flips.";
  if (outcome === "apogee") return s.nose.id === "blunt"
    ? "Tip: an ogive nose cone cuts drag a lot. Or add another fuel tank."
    : "Tip: you ran out of fuel. Add a tank, or keep the rocket pointing straight up to waste less.";
  return "Tip: keep the engine burning until you are well above the clouds.";
}

function endFlight(outcome) {
  const { score, stars, fuelPct } = computeScore(outcome);
  if (score > state.best) { state.best = score; saveBest(score); }
  const titles = {
    success: "You reached space!",
    destroyed: "Rocket destroyed",
    apogee: "Out of fuel",
    crashed: "Crashed back to Earth",
    oversteer: "Oversteered!",
  };
  const texts = {
    success: "You crossed the Kármán line, 100 km above the ground. Welcome to space.",
    destroyed: "Too many hits. The hull gave up.",
    apogee: `Your rocket coasted to ${(state.maxAlt / 1000).toFixed(1)} km and started falling back.`,
    crashed: "The rocket came back down before reaching space.",
    oversteer: `You leaned too far at ${(state.maxAlt / 1000).toFixed(1)} km. The rocket flipped over, nosed down and crashed into the Earth.`,
  };
  $("res-stars").textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
  $("res-stars").setAttribute("aria-label", `${stars} of 3 stars`);
  $("res-title").textContent = titles[outcome];
  $("res-text").textContent = texts[outcome];
  $("res-alt").textContent = `${(state.maxAlt / 1000).toFixed(1)} km`;
  $("res-time").textContent = `${Math.round(state.time)} s`;
  $("res-fuel").textContent = `${fuelPct}%`;
  $("res-hull").textContent = `${Math.max(0, state.hull)} / ${RULES.hull}`;
  $("res-score").textContent = score;
  $("res-best").textContent = state.best;
  $("best-title").textContent = state.best;
  $("res-tip").textContent = tipFor(outcome);
  setMessage("");
  setPhase("result");
  if (outcome === "success") Sound.success();
  else if (outcome !== "destroyed" && outcome !== "oversteer") Sound.fail();
  $("btn-retry").focus();
}

// ---------- HUD ----------
function updateHud() {
  const r = state.rocket;
  $("hud-alt").textContent = (r.y / 1000).toFixed(1);
  $("hud-speed").textContent = `${Math.round(Math.hypot(r.vx, r.vy))} m/s`;
  $("hud-hull").textContent = "♥".repeat(Math.max(0, state.hull)) + "♡".repeat(RULES.hull - Math.max(0, state.hull));
  const lean = Math.round(Math.abs(r.angle));
  $("hud-lean").textContent = `${lean}°`;
  $("hud-lean").className = r.lostControl || lean > RULES.safeTilt ? "bad" : "";
  $("hud-wind").textContent = `${Math.round(windAt(r.y, state.time))} m/s`;
  $("bar-fuel").style.width = `${(r.fuel / state.summary.fuel) * 100}%`;
  $("bar-throttle").style.width = `${r.throttle * 100}%`;
  $("bar-rcs").style.width = `${(r.rcs / RULES.rcsSeconds) * 100}%`;
  $("bar-stress").style.width = `${Math.min(100, (r.q / RULES.maxQ) * 100)}%`;
  $("bar-progress").style.height = `${Math.min(100, (r.y / RULES.targetAltitude) * 100)}%`;
}

// ---------- The game loop: runs every animation frame ----------
let lastFrame = performance.now();
function loop(now) {
  const realDt = Math.min(0.05, (now - lastFrame) / 1000); // cap big jumps (e.g. after a tab switch)
  lastFrame = now;

  if (!state.paused) {
    if (state.phase === "countdown") {
      const before = Math.ceil(state.countdown);
      state.countdown -= realDt * 1.4;
      const after = Math.ceil(state.countdown);
      if (after !== before && after > 0) Sound.countdown();
      if (state.countdown <= 0) {
        state.rocket.launched = true;
        setPhase("flight");
        setMessage("LIFTOFF!");
        setTimeout(() => { if ($("message").textContent === "LIFTOFF!") setMessage(""); }, 900);
      } else {
        setMessage(String(after));
      }
    } else if (state.phase === "flight") {
      updateFlight(realDt);
    }
  }

  if (state.rocket) {
    Renderer.draw(state);
    if (state.phase === "flight" || state.phase === "countdown") updateHud();
  } else {
    // Title/build screens: show an idle launch pad behind the menu.
    Renderer.draw({
      rocket: { x: 0, y: 0, vx: 0, vy: 0, angle: 0, launched: false },
      build: state.build, hazards: { list: [] }, shake: 0, invulnerable: 0,
    });
  }
  requestAnimationFrame(loop);
}

// ---------- Buttons ----------
$("btn-start").addEventListener("click", () => { Sound.init(); setPhase("build"); refreshBuild(); });
$("btn-launch").addEventListener("click", () => { Sound.init(); startCountdown(); });
$("btn-retry").addEventListener("click", startCountdown);
$("btn-rebuild").addEventListener("click", () => { setPhase("build"); refreshBuild(); });
$("btn-pause").addEventListener("click", togglePause);
$("btn-resume").addEventListener("click", togglePause);
$("btn-quit").addEventListener("click", () => { state.paused = false; setMessage(""); setPhase("build"); refreshBuild(); });
$("btn-mute").addEventListener("click", toggleMute);

// ---------- Start ----------
Renderer.init($("game"));
Renderer.camera.metresTall = 400;
setupBuilder();
$("best-title").textContent = state.best;
setPhase("title");
requestAnimationFrame(loop);
