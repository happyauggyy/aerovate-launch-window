/*
 * physics.test.js — automatic checks that the rocket maths behaves sensibly.
 * Run with:  node tests/physics.test.js
 * No libraries needed: it uses Node's built-in "assert" module.
 */
const assert = require("assert");
const { PARTS, RULES, summarizeBuild } = require("../js/parts.js");
const { airDensity, createRocket, stepRocket } = require("../js/physics.js");
const { createHazardField, updateHazards } = require("../js/hazards.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ✓", name); }
  catch (err) { console.error("  ✗", name, "\n    ", err.message); process.exitCode = 1; }
}

// Fly a build straight up at full throttle for `seconds` of simulated time.
function fly(build, seconds) {
  const rocket = createRocket(summarizeBuild(build), RULES);
  rocket.launched = true;
  let overstress = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    overstress += stepRocket(rocket, { steer: 0, throttleChange: 0 }, 1 / 60, t, RULES);
  }
  return { rocket, overstress };
}

const DEFAULT = { engine: "comet", tanks: 3, fins: "large", nose: "blunt" };

console.log("Aerovate physics tests");

test("default build is affordable and can lift off", () => {
  const s = summarizeBuild(DEFAULT);
  assert.ok(s.cost <= RULES.budget, `cost ${s.cost}`);
  assert.ok(s.twr > 1, `TWR ${s.twr}`);
});

test("a rocket with thrust-to-weight below 1 stays on the pad", () => {
  const heavy = { engine: "spark", tanks: 5, fins: "large", nose: "ogive" };
  assert.ok(summarizeBuild(heavy).twr < 1);
  const { rocket } = fly(heavy, 10);
  assert.strictEqual(rocket.y, 0);
});

test("a rocket that is not launched does not burn fuel", () => {
  const rocket = createRocket(summarizeBuild(DEFAULT), RULES);
  const before = rocket.fuel;
  stepRocket(rocket, { steer: 0, throttleChange: 0 }, 1, 0, RULES);
  assert.strictEqual(rocket.fuel, before);
});

test("burning uses fuel at the engine's burn rate", () => {
  const s = summarizeBuild(DEFAULT);
  const { rocket } = fly(DEFAULT, 10);
  const used = s.fuel - rocket.fuel;
  assert.ok(Math.abs(used - s.engine.burnRate * 10) < 1, `used ${used}`);
});

test("the rocket climbs after launch", () => {
  const { rocket } = fly(DEFAULT, 20);
  assert.ok(rocket.y > 1000, `altitude ${rocket.y}`);
  assert.ok(rocket.vy > 0);
});

test("fuel never goes below zero", () => {
  const { rocket } = fly(DEFAULT, 300);
  assert.ok(rocket.fuel >= 0);
});

test("air gets thinner with altitude", () => {
  assert.ok(airDensity(0) > airDensity(10000));
  assert.ok(airDensity(10000) > airDensity(50000));
});

test("the Titan engine at full throttle exceeds Max-Q (the player must throttle down)", () => {
  const { overstress } = fly({ engine: "titan", tanks: 4, fins: "none", nose: "ogive" }, 60);
  assert.ok(overstress > 0);
});

test("a quick tap of steering stops at the safe lean", () => {
  const rocket = createRocket(summarizeBuild(DEFAULT), RULES);
  rocket.launched = true;
  // Hold steer only until the rocket reaches the safe lean.
  for (let i = 0; rocket.angle < RULES.safeTilt && i < 600; i++) {
    stepRocket(rocket, { steer: 1, throttleChange: 0 }, 1 / 60, i / 60, RULES);
  }
  assert.strictEqual(rocket.angle, RULES.safeTilt, "fast steering stops exactly at the safe lean");
  assert.strictEqual(rocket.lostControl, false);
});

test("holding steer too long oversteers: control is lost and the rocket noses down", () => {
  const rocket = createRocket(summarizeBuild(DEFAULT), RULES);
  rocket.launched = true;
  let t = 0;
  for (; t < 30 && !rocket.lostControl; t += 1 / 60) stepRocket(rocket, { steer: 1, throttleChange: 0 }, 1 / 60, t, RULES);
  assert.ok(rocket.lostControl, "should have lost control");
  for (let i = 0; i < 300; i++) stepRocket(rocket, { steer: -1, throttleChange: 0 }, 1 / 60, t, RULES);
  assert.strictEqual(rocket.angle, 180, "steering no longer helps once control is lost");
});

test("fins give more time before oversteering", () => {
  const timeToFlip = (fins) => {
    const rocket = createRocket(summarizeBuild({ ...DEFAULT, fins }), RULES);
    rocket.launched = true;
    let t = 0;
    while (!rocket.lostControl && t < 60) { stepRocket(rocket, { steer: 1, throttleChange: 0 }, 1 / 60, t, RULES); t += 1 / 60; }
    return t;
  };
  assert.ok(timeToFlip("large") > timeToFlip("none"));
});

test("letting go of steering before the limit recovers the rocket", () => {
  const rocket = createRocket(summarizeBuild(DEFAULT), RULES);
  rocket.launched = true;
  for (let i = 0; i < 120; i++) stepRocket(rocket, { steer: 1, throttleChange: 0 }, 1 / 60, i / 60, RULES);
  assert.ok(Math.abs(rocket.angle) > RULES.safeTilt && !rocket.lostControl);
  for (let i = 0; i < 300; i++) stepRocket(rocket, { steer: 0, throttleChange: 0 }, 1 / 60, i / 60, RULES);
  assert.ok(Math.abs(rocket.angle) < 10 && !rocket.lostControl);
});

test("every build in the catalogue has a valid summary", () => {
  for (const e of PARTS.engines) for (const f of PARTS.fins) for (const n of PARTS.noses) {
    const s = summarizeBuild({ engine: e.id, tanks: 2, fins: f.id, nose: n.id });
    assert.ok(s.wetMass > s.dryMass && s.deltaV > 0 && Number.isFinite(s.twr));
  }
});

test("hazards spawn above the rocket and are cleaned up below it", () => {
  const field = createHazardField();
  const rocket = { x: 0, y: 0 };
  updateHazards(field, rocket, 3000, 0.016);
  assert.ok(field.list.length > 0);
  assert.ok(field.list.every((h) => h.y > rocket.y));
  rocket.y = 30000;
  updateHazards(field, rocket, 100, 0.016);
  assert.ok(field.list.every((h) => h.y > rocket.y - 3000));
});

console.log(`\n${passed} tests passed`);
