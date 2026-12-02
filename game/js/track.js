// Asta Circuit Rush — track geometry.
// The circuit is a closed Catmull-Rom spline through the control points in
// config.js. This module samples it into a dense ribbon and answers the two
// questions the race logic asks constantly: where on the track is this car,
// and what does the road look like just ahead.

import { TRACK_POINTS, TRACK_WIDTH } from './config.js';

const SUBDIVISIONS = 28; // samples per control segment; ~364 samples a lap

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

// Build the sampled ribbon once. Each sample carries its position, heading,
// left/right edge points, distance from the start line and segment length.
export function buildTrack() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < SUBDIVISIONS; s++) {
      samples.push(catmullRom(p0, p1, p2, p3, s / SUBDIVISIONS));
    }
  }
  const count = samples.length;
  let length = 0;
  for (let i = 0; i < count; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const seg = Math.hypot(dx, dy);
    const heading = Math.atan2(dy, dx);
    a.heading = heading;
    a.dist = length;
    a.seg = seg;
    // Unit normal pointing to the left of travel.
    a.nx = -Math.sin(heading);
    a.ny = Math.cos(heading);
    a.lx = a.x + a.nx * (TRACK_WIDTH / 2);
    a.ly = a.y + a.ny * (TRACK_WIDTH / 2);
    a.rx = a.x - a.nx * (TRACK_WIDTH / 2);
    a.ry = a.y - a.ny * (TRACK_WIDTH / 2);
    length += seg;
  }
  return { samples, count, length, width: TRACK_WIDTH };
}

// Nearest sample to (x, y), searching a window around a hint index so the
// lookup stays O(window) and never jumps across the map. The window is
// deliberately narrow (±16 samples, ~240 units): the circuit's legs come
// within 290 units of each other at the chicane, and a wider window lets the
// lookup snap to the parallel leg and teleport a car's progress. Returns the index.
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  const WINDOW = 16;
  let best = hint;
  let bestD = Infinity;
  for (let k = -WINDOW; k <= WINDOW; k++) {
    const i = (((hint + k) % count) + count) % count;
    const s = samples[i];
    const dx = s.x - x;
    const dy = s.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

// Signed progress of a car along the ribbon: how far its nearest sample moved
// since the last call, unwrapped across the start line. The distance comes
// from the samples' true cumulative distances — never from an average segment
// length, because Catmull-Rom segments are uneven and an average undercounts
// by hundreds of units mid-lap, which once put the AI's look-ahead target
// under its own nose and spun the whole field in circles. Jumps bigger than
// a few samples are ignored — a car cannot teleport, and cutting the infield
// must not bank lap distance.
export function advanceProgress(track, prevIndex, x, y) {
  const { index, dist } = nearestSample(track, x, y, prevIndex);
  let delta = index - prevIndex;
  const { count } = track;
  if (delta > count / 2) delta -= count;
  if (delta < -count / 2) delta += count;
  if (Math.abs(delta) > 24) return { index: prevIndex, dist, deltaDist: 0 };
  let deltaDist = track.samples[index].dist - track.samples[prevIndex].dist;
  if (delta > 0 && deltaDist < 0) deltaDist += track.length; // crossed the line
  if (delta < 0 && deltaDist > 0) deltaDist -= track.length; // crossed backwards
  return { index, dist, deltaDist };
}

// A point on the ribbon at a given distance from the start line, with heading.
// The sample is found by binary search on the true cumulative distances, so
// uneven segment lengths cannot shift the answer.
export function pointAtDistance(track, distance) {
  const d = ((distance % track.length) + track.length) % track.length;
  const { samples, count } = track;
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].dist <= d) lo = mid;
    else hi = mid - 1;
  }
  const i = lo;
  const s = samples[i];
  const frac = (d - s.dist) / Math.max(s.seg, 0.001);
  const next = samples[(i + 1) % count];
  return {
    x: s.x + (next.x - s.x) * frac,
    y: s.y + (next.y - s.y) * frac,
    heading: s.heading,
    nx: s.nx,
    ny: s.ny,
  };
}

// Is (x, y) on the asphalt? Used for the off-road slowdown and the dust.
export function isOnRoad(track, x, y, hint) {
  const { dist } = nearestSample(track, x, y, hint);
  return dist <= track.width / 2 + 6;
}

// Grid slot for a car at the start: two rows behind the line, staggered.
export function gridPose(track, slot) {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -1 : 1;
  const back = 55 + row * 62;
  const p = pointAtDistance(track, -back);
  return {
    x: p.x + p.nx * side * 26,
    y: p.y + p.ny * side * 26,
    heading: p.heading,
  };
}
