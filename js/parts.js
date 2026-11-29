/*
 * parts.js — every rocket part the player can choose, plus the game's rules.
 *
 * Keeping all the numbers in one file means you can rebalance the game
 * without touching any logic. Units: kilograms (kg), newtons (N),
 * kilograms per second (kg/s), metres (m).
 */

const PARTS = {
  // The engine pushes the rocket up. More thrust = faster climb,
  // but heavier engines also burn fuel faster.
  engines: [
    { id: "spark", name: "Spark", thrust: 18000, mass: 120, burnRate: 6, cost: 150,
      blurb: "Light and fuel-efficient, but weak." },
    { id: "comet", name: "Comet", thrust: 30000, mass: 200, burnRate: 9.5, cost: 300,
      blurb: "The balanced all-rounder." },
    { id: "titan", name: "Titan", thrust: 48000, mass: 350, burnRate: 15, cost: 450,
      blurb: "Huge thrust. Watch out for Max-Q!" },
  ],

  // Each fuel tank holds propellant plus its own empty (dry) weight.
  tank: { fuel: 300, dryMass: 30, cost: 90, min: 1, max: 5 },

  // Fins keep the rocket pointing straight and resist wind.
  fins: [
    { id: "none",  name: "No fins",    stability: 0.0, mass: 0,  cost: 0 },
    { id: "small", name: "Small fins", stability: 0.6, mass: 15, cost: 60 },
    { id: "large", name: "Large fins", stability: 1.0, mass: 35, cost: 110 },
  ],

  // The nose cone shape sets the drag coefficient (Cd). Lower = slipperier.
  noses: [
    { id: "blunt", name: "Blunt cap",  cd: 0.75, mass: 10, cost: 0 },
    { id: "ogive", name: "Ogive cone", cd: 0.40, mass: 20, cost: 100 },
  ],
};

const RULES = {
  budget: 1000,            // credits available on the build screen
  payloadMass: 250,        // capsule + body tube, always included (kg)
  frontalArea: 0.4,        // cross-section of the rocket (m^2)
  targetAltitude: 100000,  // the Kármán line: 100 km, the edge of space
  maxQ: 30000,             // dynamic pressure the hull can take (pascals)
  hull: 3,                 // hits the rocket can survive
  gravity: 9.81,           // m/s^2
  safeTilt: 40,            // degrees you can lean the rocket safely
  oversteerRate: 6,        // degrees/second it keeps leaning if you hold past safeTilt
  criticalTilt: 60,        // past this lean (+ up to 20 more with fins) you lose control
  rcsAccel: 12,            // sideways push from the small steering thrusters (m/s^2)
  rcsSeconds: 25,          // how long the steering thrusters' gas lasts (sim seconds)
  stressPerHull: 150000,   // Max-Q overstress (pascal-seconds) that costs one hull point
  timeScale: 2.5,          // the simulation runs 2.5x faster than real time
};

/* Work out mass, thrust and cost for a chosen set of parts. */
function summarizeBuild(build) {
  const engine = PARTS.engines.find((e) => e.id === build.engine);
  const fins = PARTS.fins.find((f) => f.id === build.fins);
  const nose = PARTS.noses.find((n) => n.id === build.nose);
  const tanks = build.tanks;

  const fuel = tanks * PARTS.tank.fuel;
  const dryMass = RULES.payloadMass + engine.mass + fins.mass + nose.mass + tanks * PARTS.tank.dryMass;
  const wetMass = dryMass + fuel;
  const cost = engine.cost + fins.cost + nose.cost + tanks * PARTS.tank.cost;

  // Thrust-to-weight ratio: must be above 1 or the rocket never leaves the pad.
  const twr = engine.thrust / (wetMass * RULES.gravity);

  // Tsiolkovsky rocket equation: how much speed the fuel can add in a vacuum.
  const exhaustVelocity = engine.thrust / engine.burnRate;
  const deltaV = exhaustVelocity * Math.log(wetMass / dryMass);

  return { engine, fins, nose, tanks, fuel, dryMass, wetMass, cost, twr, deltaV,
           burnTime: fuel / engine.burnRate };
}

// Lets the Node.js test file load this script too (ignored in the browser).
if (typeof module !== "undefined") module.exports = { PARTS, RULES, summarizeBuild };
