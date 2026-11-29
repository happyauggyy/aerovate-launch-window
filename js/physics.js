/*
 * physics.js — moves the rocket forward by one small slice of time.
 *
 * Every frame (about 60 times a second) the game calls stepRocket().
 * It adds up the forces on the rocket (thrust, gravity, drag, wind),
 * turns them into acceleration (Newton's 2nd law: a = F / m),
 * and updates speed and position.
 *
 * This file has no drawing code, so it can be tested on its own.
 */

/* Air gets thinner as you go up. This is a standard rough model. */
function airDensity(altitude) {
  return 1.225 * Math.exp(-Math.max(0, altitude) / 8500); // kg/m^3
}

/* Sideways wind in m/s. The jet stream sits between 8 and 14 km. */
function windAt(altitude, time) {
  if (altitude > 8000 && altitude < 14000) {
    return 45 + 15 * Math.sin(time * 0.7); // strong, gusty jet stream
  }
  if (altitude < 8000) return 6 * Math.sin(time * 0.3); // light breeze
  return 0; // too little air to matter
}

/* Create a fresh rocket on the launch pad from a build summary and the RULES. */
function createRocket(summary, rules) {
  return {
    x: 0, y: 0,          // position in metres (y = altitude)
    vx: 0, vy: 0,        // velocity in m/s
    angle: 0,            // tilt in degrees, 0 = straight up
    throttle: 1,         // 0..1, how hard the engine pushes
    fuel: summary.fuel,
    dryMass: summary.dryMass,
    thrust: summary.engine.thrust,
    burnRate: summary.engine.burnRate,
    cd: summary.nose.cd,
    stability: summary.fins.stability,
    rcs: rules.rcsSeconds, // steering-thruster gas left (seconds)
    q: 0,                // dynamic pressure (aerodynamic stress), pascals
    launched: false,
  };
}

/*
 * Advance the rocket by dt seconds.
 * input = { steer: -1..1, throttleChange: -1..1 }
 * Returns the stress that went over the Max-Q limit this step (0 if safe).
 */
function stepRocket(r, input, dt, time, rules) {
  // 1. Player controls: lean left/right and change the throttle.
  const turnRate = 40 + 30 * r.stability;               // degrees per second
  r.angle += input.steer * turnRate * dt;
  if (input.steer === 0) r.angle *= 1 - (0.6 + 1.5 * r.stability) * dt; // fins straighten it out
  r.angle = Math.max(-rules.maxTilt, Math.min(rules.maxTilt, r.angle));
  r.throttle = Math.max(0, Math.min(1, r.throttle + input.throttleChange * 0.8 * dt));

  // 2. Engine: only pushes while there is fuel.
  const burning = r.launched && r.fuel > 0 && r.throttle > 0;
  let thrust = 0;
  if (burning) {
    thrust = r.thrust * r.throttle;
    r.fuel = Math.max(0, r.fuel - r.burnRate * r.throttle * dt);
  }
  const mass = r.dryMass + r.fuel;
  const rad = (r.angle * Math.PI) / 180;

  // 3. Drag: air pushes back against the motion, relative to the wind.
  const rho = airDensity(r.y);
  const airVx = r.vx - windAt(r.y, time) * (1 - 0.7 * r.stability); // fins resist being pushed
  const airSpeed = Math.hypot(airVx, r.vy);
  r.q = 0.5 * rho * airSpeed * airSpeed;                 // dynamic pressure
  const dragForce = r.q * r.cd * rules.frontalArea;
  const dragX = airSpeed > 0 ? -dragForce * (airVx / airSpeed) : 0;
  const dragY = airSpeed > 0 ? -dragForce * (r.vy / airSpeed) : 0;

  // 4. Add the forces and apply Newton's 2nd law.
  let fx = thrust * Math.sin(rad) + dragX;

  // Steering thrusters (RCS): small side jets that work even with the engine off.
  if (r.launched && input.steer !== 0 && r.rcs > 0) {
    fx += input.steer * rules.rcsAccel * mass;
    r.rcs = Math.max(0, r.rcs - Math.abs(input.steer) * dt);
  }

  // Without fins, fast flight through thick air makes the rocket wobble.
  if (r.launched && r.stability < 1) {
    const shake = (1 - r.stability) * Math.min(r.q / 10000, 2);
    r.angle += (Math.random() - 0.5) * shake * 120 * dt;
  }

  const fy = thrust * Math.cos(rad) + dragY - mass * rules.gravity;

  // Sitting on the pad: the ground holds the rocket up until thrust beats weight.
  if (r.y <= 0 && fy < 0 && r.vy <= 0) {
    r.vy = 0; r.vx = 0; r.y = 0;
    return 0;
  }

  r.vx += (fx / mass) * dt;
  r.vy += (fy / mass) * dt;
  r.x += r.vx * dt;
  r.y += r.vy * dt;

  // 5. Max-Q: flying too fast in thick air overstresses the hull.
  return Math.max(0, r.q - rules.maxQ);
}

if (typeof module !== "undefined") {
  module.exports = { airDensity, windAt, createRocket, stepRocket };
}
