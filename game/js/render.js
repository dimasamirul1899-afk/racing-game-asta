// Asta Circuit Rush — all canvas drawing.
// The world is drawn in two layers: a pre-rendered grass backdrop (mow
// stripes, speckles, a few trackside trees) painted once, and the live layer
// each frame (asphalt ribbon with curbs and the chequered line, skid marks,
// drift dust, the four cars, speed lines). A minimap is drawn separately for
// the HUD.

import { WORLD } from './config.js';
import { CAR_LENGTH, CAR_WIDTH } from './car.js';

// Deterministic pseudo-random so the scenery looks the same every load.
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Renderer {
  constructor(canvas, track) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.track = track;
    this.backdrop = this._paintBackdrop();
    this.skids = []; // {x1,y1,x2,y2,life}
    this.particles = []; // {x,y,vx,vy,life,maxLife,size,color}
    this.camera = { x: 0, y: 0, zoom: 0.85 };
  }

  _paintBackdrop() {
    // The backdrop is the world plus a margin, so the camera never shows
    // bare stage background when it looks past the world's edge.
    const MARGIN = 300;
    const c = document.createElement('canvas');
    c.width = WORLD.width + MARGIN * 2;
    c.height = WORLD.height + MARGIN * 2;
    const g = c.getContext('2d');
    g.translate(MARGIN, MARGIN);
    const rnd = mulberry32(20261203);
    // Grass base with mow stripes — painted over the whole extended canvas
    // (coordinates here are world coordinates, shifted by the margin).
    g.fillStyle = '#4d8a3f';
    g.fillRect(-MARGIN, -MARGIN, WORLD.width + MARGIN * 2, WORLD.height + MARGIN * 2);
    for (let i = -5; i < 31; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
      g.fillRect(-MARGIN, i * 72, WORLD.width + MARGIN * 2, 72);
    }
    // Speckles.
    for (let i = 0; i < 2600; i++) {
      const v = rnd();
      g.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
      g.fillRect(
        -MARGIN + rnd() * (WORLD.width + MARGIN * 2),
        -MARGIN + rnd() * (WORLD.height + MARGIN * 2),
        3,
        3,
      );
    }
    // Trackside trees, kept clear of the ribbon.
    for (let i = 0; i < 90; i++) {
      const x = rnd() * WORLD.width;
      const y = rnd() * WORLD.height;
      if (this._nearRoad(x, y, 95)) continue;
      const r = 13 + rnd() * 14;
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.beginPath();
      g.ellipse(x + 5, y + 6, r, r * 0.8, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = i % 3 === 0 ? '#2e6b2a' : '#357a30';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#3f9140';
      g.beginPath();
      g.arc(x - r * 0.25, y - r * 0.25, r * 0.55, 0, Math.PI * 2);
      g.fill();
    }
    // A warm sunset band along the top edge, outside the racing line.
    const grad = g.createLinearGradient(0, 0, 0, 240);
    grad.addColorStop(0, 'rgba(255,166,66,0.20)');
    grad.addColorStop(1, 'rgba(255,166,66,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, WORLD.width, 240);
    return c;
  }

  _nearRoad(x, y, margin) {
    const { samples } = this.track;
    for (let i = 0; i < samples.length; i += 6) {
      const s = samples[i];
      const dx = s.x - x;
      const dy = s.y - y;
      if (dx * dx + dy * dy < (this.track.width / 2 + margin) ** 2) return true;
    }
    return false;
  }

  // Camera follows the player with a little velocity look-ahead.
  updateCamera(player) {
    const w = this.canvas.width / this.camera.zoom;
    const h = this.canvas.height / this.camera.zoom;
    const tx = player.x + player.vx * 0.32 - w / 2;
    const ty = player.y + player.vy * 0.32 - h / 2;
    const k = 1 - Math.exp(-5 * 0.016);
    this.camera.x += (tx - this.camera.x) * k;
    this.camera.y += (ty - this.camera.y) * k;
    this.camera.x = Math.max(-60, Math.min(WORLD.width - w + 60, this.camera.x));
    this.camera.y = Math.max(-60, Math.min(WORLD.height - h + 60, this.camera.y));
  }

  addSkid(x1, y1, x2, y2) {
    this.skids.push({ x1, y1, x2, y2, life: 1 });
    if (this.skids.length > 420) this.skids.splice(0, this.skids.length - 420);
  }

  addDust(x, y, color, count, spread) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 20 + Math.random() * spread;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 1,
        maxLife: 0.5 + Math.random() * 0.4,
        size: 3 + Math.random() * 5,
        color,
      });
    }
    if (this.particles.length > 300) {
      this.particles.splice(0, this.particles.length - 300);
    }
  }

  _updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2.4 * dt;
      p.vy *= 1 - 2.4 * dt;
      p.life -= dt / p.maxLife;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const s of this.skids) s.life -= dt * 0.06;
    this.skids = this.skids.filter((s) => s.life > 0);
  }

  draw(state, dt) {
    const ctx = this.ctx;
    const { width, height } = this.canvas;
    this._updateParticles(dt);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);
    ctx.drawImage(this.backdrop, -300, -300);
    this._drawTrack(ctx);
    this._drawSkids(ctx);
    for (const car of state.cars) this._drawCar(ctx, car, state.player === car);
    this._drawParticles(ctx);
    if (state.player) this._drawSpeedLines(ctx, state.player);
    ctx.restore();
    // Vignette for a finished, televised look.
    const vg = ctx.createRadialGradient(
      width / 2, height / 2, height * 0.45,
      width / 2, height / 2, height * 0.85,
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, width, height);
  }

  _drawTrack(ctx) {
    const { samples, count, width } = this.track;
    // Asphalt.
    ctx.beginPath();
    ctx.moveTo(samples[0].lx, samples[0].ly);
    for (let i = 1; i <= count; i++) {
      const s = samples[i % count];
      ctx.lineTo(s.lx, s.ly);
    }
    for (let i = count; i >= 0; i--) {
      const s = samples[i % count];
      ctx.lineTo(s.rx, s.ry);
    }
    ctx.closePath();
    ctx.fillStyle = '#3c414d';
    ctx.fill();

    // Kerbs: red/white blocks along both edges, every other sample.
    for (let i = 0; i < count; i += 2) {
      const s = samples[i];
      const n = samples[(i + 2) % count];
      ctx.strokeStyle = (i / 2) % 2 === 0 ? '#d33' : '#f2f2f2';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(s.lx, s.ly);
      ctx.lineTo(n.lx, n.ly);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s.rx, s.ry);
      ctx.lineTo(n.rx, n.ry);
      ctx.stroke();
    }

    // Centre dashed line.
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 30]);
    ctx.beginPath();
    ctx.moveTo(samples[0].x, samples[0].y);
    for (let i = 1; i <= count; i++) {
      const s = samples[i % count];
      ctx.lineTo(s.x, s.y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);

    // Start/finish: a chequered band across the road at sample 0.
    const s0 = samples[0];
    const cols = 6;
    const rows = 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t0 = -width / 2 + (c * width) / cols;
        const t1 = -width / 2 + ((c + 1) * width) / cols;
        const d0 = r * 9 - 9;
        const d1 = (r + 1) * 9 - 9;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
        ctx.beginPath();
        ctx.moveTo(
          s0.x + s0.nx * t0 + Math.cos(s0.heading) * d0,
          s0.y + s0.ny * t0 + Math.sin(s0.heading) * d0,
        );
        ctx.lineTo(
          s0.x + s0.nx * t1 + Math.cos(s0.heading) * d0,
          s0.y + s0.ny * t1 + Math.sin(s0.heading) * d0,
        );
        ctx.lineTo(
          s0.x + s0.nx * t1 + Math.cos(s0.heading) * d1,
          s0.y + s0.ny * t1 + Math.sin(s0.heading) * d1,
        );
        ctx.lineTo(
          s0.x + s0.nx * t0 + Math.cos(s0.heading) * d1,
          s0.y + s0.ny * t0 + Math.sin(s0.heading) * d1,
        );
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  _drawSkids(ctx) {
    ctx.strokeStyle = 'rgba(15,15,18,0.55)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const s of this.skids) {
      ctx.globalAlpha = Math.max(s.life, 0) * 0.8;
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  _drawCar(ctx, car, isPlayer) {
    const d = car.driver;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.heading);
    // Soft shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.roundRect(-CAR_LENGTH / 2 + 3, -CAR_WIDTH / 2 + 4, CAR_LENGTH, CAR_WIDTH, 7);
    ctx.fill();
    // Body.
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 7);
    ctx.fill();
    ctx.fillStyle = d.dark;
    ctx.beginPath();
    ctx.roundRect(-CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 2, CAR_LENGTH - 4, 5, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-CAR_LENGTH / 2 + 2, CAR_WIDTH / 2 - 7, CAR_LENGTH - 4, 5, 3);
    ctx.fill();
    // Cockpit + windshield.
    ctx.fillStyle = '#1b2430';
    ctx.beginPath();
    ctx.roundRect(-6, -9, 15, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#9fd8ff';
    ctx.beginPath();
    ctx.roundRect(6, -8, 5, 16, 2);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = d.dark;
    ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 2, 5, CAR_WIDTH + 4);
    // Nose stripe + number.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(CAR_LENGTH / 2 - 12, -3, 8, 6);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(d.number), -CAR_LENGTH / 2 + 12, 0);
    // Headlights.
    ctx.fillStyle = '#fff8c9';
    ctx.beginPath();
    ctx.arc(CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 + 5, 2.5, 0, Math.PI * 2);
    ctx.arc(CAR_LENGTH / 2 - 2, CAR_WIDTH / 2 - 5, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (isPlayer) {
      // Floating marker so the eye finds the player's car at once.
      const bob = Math.sin(performance.now() / 280) * 3;
      ctx.save();
      ctx.translate(car.x, car.y - 34 + bob);
      ctx.fillStyle = '#ffc93c';
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.lineTo(-9, -4);
      ctx.lineTo(9, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawParticles(ctx) {
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(p.life, 0) * 0.55;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - p.life * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawSpeedLines(ctx, player) {
    const speed = Math.abs(player.speed);
    if (speed < 380) return;
    const a = Math.min((speed - 380) / 180, 1) * 0.35;
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${a})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const t = (performance.now() / 900 + i * 0.37) % 1;
      const ang = player.heading + (i % 2 === 0 ? 0.5 : -0.5) + (i * 0.61) % 0.5;
      const r0 = 260 + t * 320;
      const x0 = player.x + Math.cos(ang) * r0;
      const y0 = player.y + Math.sin(ang) * r0;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + Math.cos(player.heading) * 46, y0 + Math.sin(player.heading) * 46);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Whole-circuit minimap for the HUD: road outline, start line, car dots.
  drawMinimap(canvas, cars, player) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const sx = w / WORLD.width;
    const sy = h / WORLD.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(10,14,20,0.72)';
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 8);
    ctx.fill();
    const { samples, count } = this.track;
    ctx.strokeStyle = '#8b93a5';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(samples[0].x * sx, samples[0].y * sy);
    for (let i = 1; i <= count; i++) {
      const s = samples[i % count];
      ctx.lineTo(s.x * sx, s.y * sy);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    const s0 = samples[0];
    ctx.beginPath();
    ctx.moveTo((s0.x - s0.nx * 14) * sx, (s0.y - s0.ny * 14) * sy);
    ctx.lineTo((s0.x + s0.nx * 14) * sx, (s0.y + s0.ny * 14) * sy);
    ctx.stroke();
    for (const car of cars) {
      ctx.fillStyle = car.driver.color;
      ctx.beginPath();
      ctx.arc(car.x * sx, car.y * sy, car === player ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car === player) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }
}
