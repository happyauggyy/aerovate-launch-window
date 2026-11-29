/*
 * hazards.js — things in the sky the rocket must dodge.
 *
 * Each altitude band has its own hazard:
 *   - birds near the ground,
 *   - weather balloons in the lower atmosphere,
 *   - space debris near the edge of space.
 * Hazards are created a little above the rocket so they scroll into view.
 */

const HAZARD_BANDS = [
  { type: "bird",    from: 400,   to: 4000,  spacing: 450,  size: 16, speed: [20, 45] },
  { type: "balloon", from: 4000,  to: 20000, spacing: 1100, size: 22, speed: [5, 25] },
  { type: "debris",  from: 55000, to: 99000, spacing: 1700, size: 18, speed: [120, 320] },
];

function createHazardField() {
  return { list: [], nextY: HAZARD_BANDS[0].from };
}

function randomBetween(a, b) {
  return a + Math.random() * (b - a);
}

/*
 * Make sure hazards exist up to `lookAhead` metres above the rocket,
 * and delete the ones far below it.
 */
function updateHazards(field, rocket, lookAhead, dt) {
  // Spawn new hazards above the rocket.
  while (field.nextY < rocket.y + lookAhead) {
    const band = HAZARD_BANDS.find((b) => field.nextY >= b.from && field.nextY < b.to);
    if (!band) {
      // In a gap between bands: jump to the start of the next band.
      const next = HAZARD_BANDS.find((b) => b.from > field.nextY);
      if (!next) { field.nextY = Infinity; break; }
      field.nextY = next.from;
      continue;
    }
    const direction = Math.random() < 0.5 ? -1 : 1;
    const speed = randomBetween(band.speed[0], band.speed[1]);
    field.list.push({
      type: band.type,
      size: band.size,                       // drawn radius in pixels
      y: field.nextY,
      // Start to one side of the rocket's path and drift across it.
      x: rocket.x - direction * randomBetween(50, 450),
      vx: direction * speed,
      spin: Math.random() * Math.PI * 2,
    });
    field.nextY += band.spacing * randomBetween(0.6, 1.4);
  }

  // Move every hazard and forget the ones the rocket has left far behind.
  for (const h of field.list) {
    h.x += h.vx * dt;
    if (h.type === "balloon") h.y += 5 * dt;  // balloons slowly rise
    h.spin += dt * (h.type === "debris" ? 3 : 0.5);
  }
  field.list = field.list.filter((h) => h.y > rocket.y - 3000 && !h.dead);
}

if (typeof module !== "undefined") {
  module.exports = { HAZARD_BANDS, createHazardField, updateHazards };
}
