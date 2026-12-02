// Asta Circuit Rush — game loop and race state machine.
// States: title -> countdown -> racing -> finished. The loop owns the clock,
// lap detection, positions, skid/dust effects and the auto-drive mode used
// for attract play (?auto=1). It exposes a tiny read-only snapshot on
// window.__astaRace so screenshots and tests can see the race state.

import { DRIVERS, RACE_LAPS, RACE, GAME_NAME } from './config.js';
import { buildTrack, gridPose } from './track.js';
import { Car } from './car.js';
import { Renderer } from './render.js';
import { Hud, fmtTime } from './hud.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';

const AUTO = new URLSearchParams(location.search).has('auto');

export class Game {
  constructor(root) {
    this.root = root;
    this.canvas = root.querySelector('#game');
    this.canvas.width = 1280;
    this.canvas.height = 720;
    this.track = buildTrack();
    this.renderer = new Renderer(this.canvas, this.track);
    this.hud = new Hud(root);
    this.input = new Input();
    this.sound = new SoundEngine();
    this.state = 'title';
    this.cars = [];
    this.player = null;
    this.raceTime = 0;
    this.cooldown = 0; // seconds left for stragglers after the player finishes
    this.countdown = 0;
    this.countdownShown = 4;
    this.lastTick = 0;
    this.raceOver = false;
    this.minimap = root.querySelector('#minimap');

    this.input.onFirstGesture = () => this.sound.ensure();
    this.hud.el.startBtn.addEventListener('click', () => this.startRace());
    this.hud.el.againBtn.addEventListener('click', () => this.startRace());
    this.hud.el.muteBtn.addEventListener('click', () => {
      this.sound.ensure();
      this.hud.setMuted(this.sound.toggleMute());
    });
    window.addEventListener('resize', () => this._fitCanvas());
    this._fitCanvas();
    if (AUTO) this.startRace();
  }

  _fitCanvas() {
    const wrap = this.root.querySelector('#stage');
    const rect = wrap.getBoundingClientRect();
    const scale = Math.min(rect.width / 1280, rect.height / 720);
    this.canvas.style.width = `${Math.floor(1280 * scale)}px`;
    this.canvas.style.height = `${Math.floor(720 * scale)}px`;
  }

  _resetCars() {
    this.cars = DRIVERS.map((driver, i) => new Car(driver, gridPose(this.track, i), this.track));
    this.player = this.cars[0];
    this.player.position = 4;
    this.cars.forEach((c, i) => { c.position = i + 1; });
  }

  startRace() {
    this.sound.ensure();
    this._resetCars();
    this.raceTime = 0;
    this.countdown = RACE.countdownStep * 3;
    this.countdownShown = 4;
    this.raceOver = false;
    this.state = 'countdown';
    this.hud.hideTitle();
    this.hud.hideResults();
    this.hud.showMessage(`${GAME_NAME} — ${RACE_LAPS} laps, beat the field!`, 2.5);
  }

  // One fixed-ish frame. dt is clamped so a tab switch cannot teleport cars.
  frame(now) {
    const dt = Math.min(Math.max((now - this.lastTick) / 1000, 0), 0.05);
    this.lastTick = now;
    this._update(dt, now / 1000);
    this.renderer.draw(
      { cars: this.cars, player: this.player },
      dt,
    );
    if (this.state === 'racing' || this.state === 'cooldown' || this.state === 'finished') {
      this.hud.update(this.player, this.cars, this.raceTime);
      this.renderer.drawMinimap(this.minimap, this.cars, this.player);
    }
    this.hud.tick(now);
    this.input.endFrame();
  }

  _update(dt, now) {
    if (this.state === 'countdown') {
      this.countdown -= dt;
      const shown = Math.ceil(this.countdown / RACE.countdownStep);
      if (shown !== this.countdownShown && shown >= 0) {
        this.countdownShown = shown;
        this.hud.showCountdown(shown);
        this.sound.countdownTick(shown === 0);
      }
      if (this.countdown <= -RACE.goHold) {
        this.state = 'racing';
        this.hud.hideCountdown();
        this.hud.showMessage('GO!', 1);
        for (const car of this.cars) car.lapStartTime = 0;
      }
      return;
    }
    if (this.state !== 'racing' && this.state !== 'cooldown') return;

    this.raceTime += dt;
    // In the cooldown the player's car is driven by the AI while the field
    // catches up; the player has already banked their finish time.
    const playerAuto = AUTO || this.state === 'cooldown';
    const leaderProgress = Math.max(...this.cars.map((c) => c.progress));

    for (const car of this.cars) {
      const input = car === this.player
        ? (playerAuto ? car.driveAI(dt, this.track, leaderProgress, this.raceTime) : this.input.driving())
        : car.driveAI(dt, this.track, leaderProgress, this.raceTime);
      const prevX = car.x;
      const prevY = car.y;
      car.step(dt, input, this.track);
      car.raceTime = this.raceTime;
      // Lap line: progress crossed a whole lap with checkpoints visited.
      if (!car.finished && car.progress >= car.lap * this.track.length) {
        if (car.checkpoints.every(Boolean)) {
          const lapBefore = car.lap;
          car.completeLap(this.raceTime);
          if (car === this.player) {
            if (car.lap > RACE_LAPS) {
              car.finished = true;
              car.finishTime = this.raceTime;
              this._beginCooldown();
            } else {
              this.hud.showMessage(
                car.lap === RACE_LAPS ? 'FINAL LAP!' : `Lap ${car.lap} — ${fmtTime(car.lastLapTime)}`,
                2,
              );
              this.sound.beep(660, 0.15);
            }
          } else if (car.lap > RACE_LAPS) {
            car.finished = true;
            car.finishTime = this.raceTime;
          }
          void lapBefore;
        } else {
          // Crossed the line without the checkpoints: no lap, keep going.
          car.progress = (car.lap - 1) * this.track.length + car.progress % this.track.length;
        }
      }
      // Skid marks + dust from sliding or grass.
      if (car.drifting || car.skid > 0.45) {
        const bx = car.x - Math.cos(car.heading) * 16;
        const by = car.y - Math.sin(car.heading) * 16;
        this.renderer.addSkid(prevX, prevY, bx, by);
        if (Math.random() < 0.5) {
          this.renderer.addDust(bx, by, car.offRoad ? '#8a6f4d' : '#c9c9c9', 1, 30);
        }
      } else if (car.offRoad && Math.abs(car.speed) > 120 && Math.random() < 0.3) {
        this.renderer.addDust(car.x, car.y, '#8a6f4d', 1, 40);
      }
    }

    // Car-to-car contact.
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const a = this.cars[i];
        const b = this.cars[j];
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d < 40) {
          Car.separate(a, b);
          if ((a === this.player || b === this.player) && Math.random() < 0.3) this.sound.thud();
        }
      }
    }

    // Positions from total progress (finished cars keep their finish order).
    const ranked = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    ranked.forEach((car, i) => { car.position = i + 1; });

    // Reset key: put the player back on the ribbon, crawling.
    if (this.input.wasPressed('KeyR') && !this.player.finished) {
      const p = this.track.samples[this.player.sampleIndex];
      this.player.x = p.x;
      this.player.y = p.y;
      this.player.heading = p.heading;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.speed = 0;
      this.hud.showMessage('Back on track', 1.2);
    }
    if (this.input.wasPressed('KeyM')) {
      this.sound.ensure();
      this.hud.setMuted(this.sound.toggleMute());
    }
    if (this.input.wasPressed('Enter') && this.raceOver) this.startRace();

    // Engine + skid audio follows the player.
    this.sound.update(
      Math.abs(this.player.speed) / 560,
      this.player.skid,
      this.state === 'racing' || this.state === 'cooldown',
    );

    // Cooldown: the flag stays out until the field finishes or time runs out.
    if (this.state === 'cooldown') {
      this.cooldown -= dt;
      const allDone = this.cars.every((c) => c.finished);
      if (allDone || this.cooldown <= 0) this._finishRace();
    }

    // Camera + debug snapshot.
    this.renderer.updateCamera(this.player);
    window.__astaRace = {
      state: this.state,
      lap: this.player.lap,
      laps: RACE_LAPS,
      position: this.player.position,
      speed: Math.abs(this.player.speed),
      progress: this.player.progress,
      trackLength: this.track.length,
      raceTime: this.raceTime,
      finished: this.player.finished,
      cars: this.cars.map((c) => ({ name: c.driver.name, lap: c.lap, progress: c.progress })),
    };

    // Safety cap: positions stand when the clock runs out.
    if (this.raceTime >= RACE.maxRaceTime && !this.raceOver) this._finishRace();
  }

  // The player took the flag: keep the race running so every rival banks a
  // real finish time, then call the results. At most 20 seconds of waiting.
  _beginCooldown() {
    this.state = 'cooldown';
    this.cooldown = 20;
    const pos = ['1st', '2nd', '3rd', '4th'][this.player.position - 1];
    this.hud.showMessage(`You finished ${pos}! Waiting for the field…`, 3);
    if (this.player.position === 1) this.sound.fanfare();
  }

  _finishRace() {
    this.raceOver = true;
    this.state = 'finished';
    for (const car of this.cars) {
      if (!car.finished) {
        car.finished = true;
        car.finishTime = this.raceTime;
      }
    }
    const ranked = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    ranked.forEach((car, i) => { car.position = i + 1; });
    if (this.player.position === 1) this.sound.fanfare();
    this.hud.showResults(this.cars, this.player);
  }
}

// Boot: the page owns one Game and one animation loop.
const game = new Game(document.getElementById('app'));
window.__astaGame = game; // read-only debug hook for tests and screenshots
function loop(now) {
  if (!game.lastTick) game.lastTick = now;
  game.frame(now);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
