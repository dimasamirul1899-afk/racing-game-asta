// Asta Circuit Rush — car physics and rival AI.
// One Car class serves the player and the AI: the same arcade model (forward
// speed along the heading, a velocity vector with grip killing sideways slide
// so handbrake turns drift), with the input either coming from the keyboard
// or from the rival driver brain in driveAI().

import { PHYSICS } from './config.js';
import {
  advanceProgress,
  isOnRoad,
  nearestSample,
  pointAtDistance,
} from './track.js';

const CAR_LENGTH = 46;
const CAR_WIDTH = 24;
const CAR_RADIUS = 21; // collision circle

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class Car {
  constructor(driver, pose, track) {
    this.driver = driver;
    this.x = pose.x;
    this.y = pose.y;
    this.heading = pose.heading;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0; // signed speed along the heading
    this.sampleIndex = 0;
    this.progress = 0; // unwrapped distance along the ribbon
    this.lap = 1;
    this.checkpoints = [false, false, false]; // 25% / 50% / 75% of the lap
    this.lapStartTime = 0;
    this.lastLapTime = 0;
    this.bestLapTime = 0;
    this.totalTime = 0;
    this.finished = false;
    this.finishTime = 0;
    this.position = 0;
    this.offRoad = false;
    this.drifting = false;
    this.skid = 0; // 0..1, how hard the tyres are sliding
    this.aiOffset = (driver.aggression - 0.5) * 90; // personal racing line
    this.aiSteer = 0; // smoothed steering, so rivals track the line
    this.aiTargetSpeed = 1;
    this.raceTime = 0;
    void track;
  }

  // --- physics step. `input` is { throttle 0..1, brake 0..1, steer -1..1,
  // handbrake bool }. `dt` is seconds.
  step(dt, input, track) {
    const onRoad = isOnRoad(track, this.x, this.y, this.sampleIndex);
    this.offRoad = !onRoad;

    // Longitudinal: throttle, brake, drag, grass penalty.
    const maxSpeed = onRoad
      ? PHYSICS.maxSpeed
      : PHYSICS.offRoadMaxSpeed;
    if (input.throttle > 0) {
      this.speed += PHYSICS.accel * input.throttle * dt;
    }
    if (input.brake > 0) {
      if (this.speed > 5) this.speed -= PHYSICS.brake * input.brake * dt;
      else this.speed -= PHYSICS.reverseAccel * input.brake * dt;
    }
    this.speed -= this.speed * PHYSICS.drag * dt;
    if (!onRoad) this.speed -= this.speed * PHYSICS.offRoadDrag * dt;
    if (input.handbrake) this.speed -= this.speed * PHYSICS.handbrakeDrag * dt;
    this.speed = clamp(this.speed, -PHYSICS.maxReverse, maxSpeed);

    // Steering fades as speed rises, and reverses when reversing.
    const speedFactor = clamp(Math.abs(this.speed) / PHYSICS.maxSpeed, 0, 1);
    const steerAuthority =
      PHYSICS.steerRate * (1 - PHYSICS.steerSpeedFalloff * speedFactor);
    const steerSign = this.speed >= 0 ? 1 : -1;
    this.heading +=
      input.steer * steerAuthority * steerSign * clamp(Math.abs(this.speed) / 120, 0.15, 1) * dt;

    // Velocity follows the heading, but keeps a sideways component that grip
    // bleeds away — low grip while handbraking is what makes the drift.
    const grip = input.handbrake ? PHYSICS.handbrakeGrip : PHYSICS.grip;
    const fx = Math.cos(this.heading);
    const fy = Math.sin(this.heading);
    const forward = this.vx * fx + this.vy * fy;
    const sideX = this.vx - forward * fx;
    const sideY = this.vy - forward * fy;
    const bleed = Math.exp(-grip * dt);
    this.vx = forward * fx + sideX * bleed;
    this.vy = forward * fy + sideY * bleed;
    // Re-apply the longitudinal speed along the new heading.
    this.vx = fx * this.speed + sideX * bleed;
    this.vy = fy * this.speed + sideY * bleed;

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    const sideSpeed = Math.hypot(sideX, sideY);
    this.skid = clamp(sideSpeed / 160, 0, 1);
    this.drifting = input.handbrake && Math.abs(this.speed) > 140 && this.skid > 0.25;

    // Lap bookkeeping from ribbon progress.
    const adv = advanceProgress(track, this.sampleIndex, this.x, this.y);
    this.sampleIndex = adv.index;
    this.progress += adv.deltaDist;
    const lapDist = this.progress - (this.lap - 1) * track.length;
    const frac = lapDist / track.length;
    if (frac > 0.25) this.checkpoints[0] = true;
    if (frac > 0.5) this.checkpoints[1] = true;
    if (frac > 0.75) this.checkpoints[2] = true;
  }

  // Called when this car crosses the line with all checkpoints visited.
  completeLap(now) {
    const lapTime = now - this.lapStartTime;
    this.lastLapTime = lapTime;
    if (!this.bestLapTime || lapTime < this.bestLapTime) this.bestLapTime = lapTime;
    this.lap += 1;
    this.lapStartTime = now;
    this.checkpoints = [false, false, false];
  }

  // --- rival brain. Steers at a point ahead on the ribbon, brakes for the
  // corner after it, and holds a personal line offset. `leaderProgress` is
  // used for a gentle rubber band so the field stays close all race.
  // Recovery rules, learned the hard way: corner sharpness is measured on
  // the track itself (never against the car's heading, or a spun car
  // handbrakes forever); a car lost in the grass aims at the ribbon, not
  // ahead of it; a car facing the wrong way brakes first and rotates,
  // instead of throttling into a donut.
  driveAI(dt, track, leaderProgress, raceTime) {
    const speed = Math.abs(this.speed);
    const here = nearestSample(track, this.x, this.y, this.sampleIndex);
    const offLine = here.dist;
    const lost = offLine > track.width / 2 + 30;

    const lookahead = 110 + speed * 0.75;
    let tx;
    let ty;
    if (lost) {
      const s = track.samples[here.index];
      tx = s.x;
      ty = s.y;
    } else {
      const target = pointAtDistance(track, this.progress + lookahead);
      tx = target.x + target.nx * this.aiOffset;
      ty = target.y + target.ny * this.aiOffset;
    }
    const desired = Math.atan2(ty - this.y, tx - this.x);
    const diff = angleDiff(desired, this.heading);

    // How sharp is the road ahead? Measured ribbon-to-ribbon over the next
    // stretch the car will actually cover, so straights stay fast.
    const nowHeading = pointAtDistance(track, this.progress).heading;
    const aheadHeading = pointAtDistance(track, this.progress + lookahead * 1.1).heading;
    const corner = Math.abs(angleDiff(aheadHeading, nowHeading));
    let targetSpeed = (560 - Math.min(corner * 480, 300)) * this.driver.skill;
    // Rubber band: stragglers gain a little, the leader gives a little back.
    const gap = leaderProgress - this.progress;
    if (gap > 260) targetSpeed *= 1.06;
    if (gap < -260) targetSpeed *= 0.96;
    // Nerves: an aggressive rival brakes later and carries more speed in.
    targetSpeed *= 1 + (this.driver.aggression - 0.5) * 0.08;
    if (lost) targetSpeed = Math.min(targetSpeed, 300);

    // Smooth the steering so the car tracks the line instead of weaving.
    const rawSteer = clamp(diff * 1.7, -1, 1);
    this.aiSteer += (rawSteer - this.aiSteer) * Math.min(1, dt * 8);
    const input = { throttle: 0, brake: 0, steer: this.aiSteer, handbrake: false };
    // Debug snapshot (read by tests/screenshots, never shown to players).
    this.debug = { tx, ty, diff, corner, targetSpeed, lost, offLine };
    if (Math.abs(diff) > 2.3 && speed > 60) {
      // Facing the wrong way: brake, rotate, do not throttle into a spin.
      input.brake = 0.8;
      input.steer = clamp(diff * 1.2, -1, 1);
    } else if (this.speed < targetSpeed) {
      input.throttle = 1;
    } else if (this.speed > targetSpeed + 30) {
      input.brake = 0.7;
    }
    // A sharp hairpin at speed, car roughly aligned: flick the handbrake.
    if (corner > 0.85 && speed > 180 && Math.abs(diff) < 0.9) {
      input.handbrake = true;
    }
    void raceTime;
    return input;
  }

  // Push two overlapping cars apart so the pack cannot stack on one spot.
  static separate(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const min = CAR_RADIUS * 2 - 4;
    if (d === 0 || d >= min) return;
    const push = (min - d) / 2;
    const nx = dx / d;
    const ny = dy / d;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
    // Scrub a little speed off both cars in the contact.
    a.speed *= 0.985;
    b.speed *= 0.985;
  }
}

export { CAR_LENGTH, CAR_WIDTH, CAR_RADIUS };
