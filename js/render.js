/*
 * render.js — draws one frame on the <canvas>.
 *
 * The world is measured in metres, but the screen is measured in pixels.
 * The "camera" decides which part of the world is visible and how zoomed
 * in we are; toScreen() converts a world position into a pixel position.
 */

const STARS = Array.from({ length: 160 }, () => ({
  x: Math.random(), y: Math.random(), r: Math.random() * 1.4 + 0.3, twinkle: Math.random() * 6,
}));

// Blend between two colours, t from 0 to 1.
function mixColor(a, b, t) {
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// Sky colour stops by altitude: blue at the ground, black in space.
const SKY = [
  { alt: 0,      top: [92, 160, 225], bottom: [170, 210, 240] },
  { alt: 15000,  top: [30, 60, 130],  bottom: [70, 120, 190] },
  { alt: 45000,  top: [8, 14, 45],    bottom: [20, 35, 85] },
  { alt: 100000, top: [1, 2, 8],      bottom: [5, 8, 25] },
];

function skyAt(alt) {
  for (let i = 0; i < SKY.length - 1; i++) {
    const a = SKY[i], b = SKY[i + 1];
    if (alt <= b.alt) {
      const t = Math.max(0, (alt - a.alt) / (b.alt - a.alt));
      return { top: mixColor(a.top, b.top, t), bottom: mixColor(a.bottom, b.bottom, t) };
    }
  }
  const last = SKY[SKY.length - 1];
  return { top: mixColor(last.top, last.top, 0), bottom: mixColor(last.bottom, last.bottom, 0) };
}

const Renderer = {
  canvas: null, ctx: null, width: 0, height: 0,
  camera: { x: 0, y: 0, metresTall: 400 },
  particles: [],

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.resize();
    window.addEventListener("resize", () => this.resize());
  },

  /* Match the canvas to its on-screen size, sharp on high-DPI phones too. */
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },

  get scale() { return this.height / this.camera.metresTall; }, // pixels per metre

  /* World metres -> screen pixels. The rocket sits 72% of the way down,
     so you can see more of what is coming. */
  toScreen(wx, wy) {
    return {
      x: this.width / 2 + (wx - this.camera.x) * this.scale,
      y: this.height * 0.72 - (wy - this.camera.y) * this.scale,
    };
  },

  /* Follow the rocket and zoom out as it speeds up. */
  updateCamera(rocket, dt) {
    const speed = Math.hypot(rocket.vx, rocket.vy);
    const wanted = Math.min(3000, Math.max(400, 400 + speed * 2.5));
    this.camera.metresTall += (wanted - this.camera.metresTall) * Math.min(1, dt * 2);
    this.camera.x = rocket.x;
    this.camera.y = rocket.y;
  },

  /* Smoke puffs behind the engine. */
  emitSmoke(rocket) {
    const rad = (rocket.angle * Math.PI) / 180;
    const behind = 30 / this.scale; // ~30 px below the rocket, in metres
    this.particles.push({
      x: rocket.x - Math.sin(rad) * behind + (Math.random() - 0.5) * 6 / this.scale,
      y: rocket.y - Math.cos(rad) * behind,
      life: 1, size: 6 + Math.random() * 6,
    });
  },

  draw(state) {
    const { ctx, width: W, height: H } = this;
    const { rocket, build, hazards, shake } = state;

    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake * 14, (Math.random() - 0.5) * shake * 14);

    // 1. Sky
    const sky = skyAt(rocket.y);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, sky.top);
    grad.addColorStop(1, sky.bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    // 2. Stars fade in above 12 km
    const starAlpha = Math.min(1, Math.max(0, (rocket.y - 12000) / 30000));
    if (starAlpha > 0) {
      const t = performance.now() / 1000;
      for (const s of STARS) {
        ctx.globalAlpha = starAlpha * (0.6 + 0.4 * Math.sin(t * 1.5 + s.twinkle));
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    this.drawAltitudeMarks(rocket);
    this.drawClouds(rocket);
    this.drawJetStream(rocket);
    this.drawGround();

    // 3. Smoke
    for (const p of this.particles) {
      const s = this.toScreen(p.x, p.y);
      ctx.globalAlpha = p.life * 0.5;
      ctx.fillStyle = rocket.y > 30000 ? "#9ab" : "#ddd";
      ctx.beginPath();
      ctx.arc(s.x, s.y, p.size * (2 - p.life), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 4. Hazards, plus warning arrows for those just above the screen
    for (const h of hazards.list) {
      const s = this.toScreen(h.x, h.y);
      if (s.y < -h.size) {
        if (s.y > -H * 0.8 && s.x > 0 && s.x < W) this.drawWarning(s.x, h.type);
        continue;
      }
      if (s.y > H + h.size) continue;
      this.drawHazard(h, s.x, s.y);
    }

    // 5. The rocket itself
    const rs = this.toScreen(rocket.x, rocket.y);
    const flicker = state.invulnerable > 0 && Math.floor(performance.now() / 80) % 2 === 0;
    if (!state.exploded && !flicker) this.drawRocket(rs.x, rs.y, rocket, build);
    if (state.exploded) this.drawExplosion(rs.x, rs.y, state.explodeTime);

    ctx.restore();
  },

  drawGround() {
    const { ctx, width: W, height: H } = this;
    const g = this.toScreen(0, 0);
    if (g.y > H + 10) return;
    ctx.fillStyle = "#3d6b35";
    ctx.fillRect(-20, g.y, W + 40, H - g.y + 40);
    ctx.fillStyle = "#2e5228";
    ctx.fillRect(-20, g.y, W + 40, 6);
    // Launch tower beside the pad
    const towerX = g.x - 26, towerH = 95 * Math.min(1, this.scale);
    ctx.strokeStyle = "#b33";
    ctx.lineWidth = 3;
    ctx.strokeRect(towerX - 6, g.y - towerH, 12, towerH);
    for (let y = g.y - towerH; y < g.y; y += 12) {
      ctx.beginPath(); ctx.moveTo(towerX - 6, y); ctx.lineTo(towerX + 6, y + 12); ctx.stroke();
    }
    ctx.fillStyle = "#555";
    ctx.fillRect(g.x - 30, g.y - 4, 60, 6);
  },

  drawAltitudeMarks(rocket) {
    const { ctx, width: W } = this;
    ctx.font = "12px system-ui, sans-serif";
    // Small ticks every 500 m help you feel the speed.
    const step = 500;
    const top = rocket.y + this.camera.metresTall * 0.8;
    const bottom = rocket.y - this.camera.metresTall * 0.4;
    for (let a = Math.ceil(bottom / step) * step; a < top; a += step) {
      if (a <= 0) continue;
      const s = this.toScreen(0, a);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(0, s.y, a % 5000 === 0 ? 26 : 10, 1);
      if (a % 5000 === 0) ctx.fillText(`${a / 1000} km`, 30, s.y + 4);
    }
    // The finish line: the Kármán line at 100 km.
    const k = this.toScreen(0, RULES.targetAltitude);
    if (k.y > -20 && k.y < this.height + 20) {
      ctx.strokeStyle = "#ffd54a";
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, k.y); ctx.lineTo(W, k.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffd54a";
      ctx.fillText("KÁRMÁN LINE — 100 km — SPACE", W / 2 - 100, k.y - 8);
    }
  },

  drawClouds(rocket) {
    if (rocket.y > 12000) return;
    const { ctx } = this;
    // Clouds sit at fixed spots in the world, chosen by a repeatable pattern.
    for (let i = 0; i < 40; i++) {
      const alt = 1200 + i * 230;
      const x = ((i * 7919) % 2400) - 1200;
      const s = this.toScreen(x, alt);
      if (s.y < -60 || s.y > this.height + 60) continue;
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      const w = 40 + (i % 5) * 14;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, w, w * 0.32, 0, 0, Math.PI * 2);
      ctx.ellipse(s.x + w * 0.4, s.y - 6, w * 0.6, w * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  drawJetStream(rocket) {
    if (rocket.y < 6000 || rocket.y > 16000) return;
    const { ctx, width: W } = this;
    const t = performance.now() / 1000;
    ctx.strokeStyle = "rgba(200,230,255,0.45)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 30; i++) {
      const alt = 8000 + (i / 30) * 6000;
      const s = this.toScreen(0, alt);
      if (s.y < 0 || s.y > this.height) continue;
      const x = ((i * 137 + t * 260) % (W + 200)) - 100;
      ctx.beginPath(); ctx.moveTo(x, s.y); ctx.lineTo(x + 50, s.y); ctx.stroke();
    }
    const label = this.toScreen(0, 14000);
    if (label.y > 0 && label.y < this.height) {
      ctx.fillStyle = "rgba(220,240,255,0.8)";
      ctx.fillText("JET STREAM →", W - 120, label.y + 16);
    }
  },

  drawHazard(h, x, y) {
    const { ctx } = this;
    const r = h.size;
    ctx.save();
    ctx.translate(x, y);
    if (h.type === "bird") {
      const flap = Math.sin(performance.now() / 90 + h.spin) * 5;
      ctx.strokeStyle = "#222";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-r, -flap); ctx.quadraticCurveTo(-r / 2, -r / 2, 0, 0);
      ctx.quadraticCurveTo(r / 2, -r / 2, r, -flap);
      ctx.stroke();
    } else if (h.type === "balloon") {
      ctx.strokeStyle = "#ccc"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, r); ctx.lineTo(0, r + 18); ctx.stroke();
      ctx.fillStyle = "#f4f4f4";
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#e05050";
      ctx.fillRect(-4, r + 16, 8, 6);
    } else {
      ctx.rotate(h.spin);
      ctx.fillStyle = "#8a8f99";
      ctx.strokeStyle = "#c9ced6";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-r, -r * 0.4); ctx.lineTo(-r * 0.2, -r); ctx.lineTo(r, -r * 0.5);
      ctx.lineTo(r * 0.6, r * 0.7); ctx.lineTo(-r * 0.5, r);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#4a6fa5"; // a broken solar panel
      ctx.fillRect(-r * 0.3, -r * 0.3, r * 0.6, r * 0.6);
    }
    ctx.restore();
  },

  drawWarning(x, type) {
    const { ctx } = this;
    ctx.fillStyle = type === "debris" ? "#ff5252" : "#ffb300";
    ctx.beginPath();
    ctx.moveTo(x, 6); ctx.lineTo(x - 8, 20); ctx.lineTo(x + 8, 20);
    ctx.closePath(); ctx.fill();
  },

  drawRocket(x, y, rocket, build) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rocket.angle * Math.PI) / 180);

    // Flame (only while burning)
    if (rocket.launched && rocket.fuel > 0 && rocket.throttle > 0) {
      const len = 18 + rocket.throttle * 30 + Math.random() * 10;
      const flame = ctx.createLinearGradient(0, 0, 0, len);
      flame.addColorStop(0, "#fff6c0");
      flame.addColorStop(0.4, "#ffb300");
      flame.addColorStop(1, "rgba(255,80,0,0)");
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-7, 0); ctx.quadraticCurveTo(0, len * 1.2, 7, 0);
      ctx.fill();
    }

    // Fins
    if (build.fins !== "none") {
      const f = build.fins === "large" ? 14 : 9;
      ctx.fillStyle = "#c62828";
      ctx.beginPath(); ctx.moveTo(-8, -4); ctx.lineTo(-8 - f, 4); ctx.lineTo(-8, -18); ctx.fill();
      ctx.beginPath(); ctx.moveTo(8, -4); ctx.lineTo(8 + f, 4); ctx.lineTo(8, -18); ctx.fill();
    }

    // Body: one stripe per fuel tank
    const bodyH = 26 + build.tanks * 7;
    ctx.fillStyle = "#eceff1";
    ctx.fillRect(-8, -bodyH, 16, bodyH);
    ctx.fillStyle = "#90a4ae";
    for (let i = 1; i <= build.tanks; i++) ctx.fillRect(-8, -i * 7 - 4, 16, 1.5);
    ctx.fillStyle = "#37474f";
    ctx.fillRect(-6, -2, 12, 4); // engine bell

    // Window
    ctx.fillStyle = "#4fc3f7";
    ctx.beginPath(); ctx.arc(0, -bodyH + 8, 3, 0, Math.PI * 2); ctx.fill();

    // Nose cone
    ctx.fillStyle = "#c62828";
    ctx.beginPath();
    if (build.nose === "ogive") {
      ctx.moveTo(-8, -bodyH);
      ctx.quadraticCurveTo(-7, -bodyH - 16, 0, -bodyH - 24);
      ctx.quadraticCurveTo(7, -bodyH - 16, 8, -bodyH);
    } else {
      ctx.moveTo(-8, -bodyH); ctx.lineTo(-5, -bodyH - 8); ctx.lineTo(5, -bodyH - 8); ctx.lineTo(8, -bodyH);
    }
    ctx.fill();
    ctx.restore();
  },

  drawExplosion(x, y, t) {
    const { ctx } = this;
    const r = 10 + t * 120;
    ctx.globalAlpha = Math.max(0, 1 - t);
    const g = ctx.createRadialGradient(x, y - 20, 0, x, y - 20, r);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.3, "#ffb300");
    g.addColorStop(1, "rgba(255,40,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y - 20, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  },
};
