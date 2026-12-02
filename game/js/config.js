// Asta Circuit Rush — shared tuning and content data.
// Every number that shapes how the race feels lives here, so the rest of the
// game reads like rules instead of magic constants.

export const GAME_NAME = 'Asta Circuit Rush';
export const GAME_TAGLINE = 'Three laps. Four cars. One sunset circuit.';

// World size in track units. The canvas shows a camera window into this world.
export const WORLD = { width: 2600, height: 1800 };

// Closed-loop centreline of the circuit, clockwise. Catmull-Rom sampling in
// track.js turns these control points into a smooth drivable ribbon. The
// shape is a fast outer loop with a tight inner chicane near the bottom, so
// braking early into the chicane is where races are won.
export const TRACK_POINTS = [
  { x: 520, y: 1420 }, // start/finish straight (bottom-left)
  { x: 360, y: 1020 }, // left climb
  { x: 460, y: 560 }, // north-west sweeper
  { x: 820, y: 330 }, // top straight entry
  { x: 1320, y: 290 }, // top straight
  { x: 1820, y: 380 }, // top-right kink
  { x: 2160, y: 640 }, // right drop
  { x: 2290, y: 1020 }, // far-right hairpin approach
  { x: 2100, y: 1400 }, // south-east corner
  { x: 1700, y: 1570 }, // bottom straight
  { x: 1360, y: 1410 }, // chicane in
  { x: 1120, y: 1590 }, // chicane out (tight)
  { x: 760, y: 1560 }, // run back to the line
];

export const TRACK_WIDTH = 118;
export const RACE_LAPS = 3;

// Arcade physics, tuned so the car feels quick but needs braking for corners.
export const PHYSICS = {
  accel: 620, // units / s^2 at full throttle
  brake: 900, // units / s^2
  reverseAccel: 320,
  maxSpeed: 560, // ~200 km/h on the HUD scale
  maxReverse: 160,
  drag: 0.55, // 1/s, rolling + aero drag at speed
  offRoadDrag: 2.4, // extra drag on grass
  offRoadMaxSpeed: 230, // grass caps the speed hard
  steerRate: 2.6, // rad / s at full lock, scaled down with speed
  steerSpeedFalloff: 0.45, // how much steering fades at top speed
  grip: 9.0, // 1/s, how fast sideways slide is killed (lower = driftier)
  handbrakeGrip: 2.2,
  handbrakeDrag: 1.1,
  wallBounce: 0.35, // speed kept after a soft off-road scrape
};

// The field. The player is index 0; the rest are AI rivals with their own
// pace, line and nerve, so each race plays a little differently.
export const DRIVERS = [
  {
    name: 'ASTA',
    color: '#ffc93c',
    dark: '#b98a12',
    number: 7,
    skill: 1.0, // player baseline; AI skill scales their top speed
    aggression: 0.5,
    isPlayer: true,
  },
  {
    name: 'KOMET',
    color: '#e5484d',
    dark: '#8f1d20',
    number: 21,
    skill: 0.985,
    aggression: 0.8,
    isPlayer: false,
  },
  {
    name: 'BAYU',
    color: '#3fa7ff',
    dark: '#1c5f9e',
    number: 12,
    skill: 0.965,
    aggression: 0.6,
    isPlayer: false,
  },
  {
    name: 'SENJA',
    color: '#7ee081',
    dark: '#2f7a33',
    number: 33,
    skill: 0.945,
    aggression: 0.4,
    isPlayer: false,
  },
];

// Countdown timing (seconds) and the race clock.
export const RACE = {
  countdownStep: 0.9,
  goHold: 0.6,
  maxRaceTime: 300, // safety cap: the race ends on time, positions stand
};

// HUD speed scale: track units per second -> displayed km/h.
export const SPEED_SCALE = 0.36;
