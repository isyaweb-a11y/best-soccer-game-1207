// Volcano Cup — configuration: pitch geometry, teams, tuning.
// One file, one job: every number the rest of the game shares lives here.

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 800;

// The pitch rectangle, in canvas pixels. Stands and the scoreboard live outside it.
export const PITCH = {
  left: 110,
  top: 150,
  right: 1170,
  bottom: 660,
};
export const PITCH_WIDTH = PITCH.right - PITCH.left;
export const PITCH_HEIGHT = PITCH.bottom - PITCH.top;
export const CENTER_X = (PITCH.left + PITCH.right) / 2;
export const CENTER_Y = (PITCH.top + PITCH.bottom) / 2;

// Goals sit on the left and right edges; the mouth is centred on the pitch.
export const GOAL_MOUTH_HALF = 78;
export const GOAL_DEPTH = 26;

export const MATCH_SECONDS = 120;
export const TEAM_SIZE = 5; // four outfielders plus a goalkeeper, each side.

export const TEAMS = {
  home: {
    key: 'home',
    name: 'Ember Strikers',
    short: 'EMB',
    shirt: '#e8491d',
    shirtDark: '#a92f0c',
    shorts: '#2b2b2b',
    socks: '#e8491d',
    attackX: 1, // attacks the right-hand goal.
  },
  away: {
    key: 'away',
    name: 'Tide Rovers',
    short: 'TID',
    shirt: '#1d7fe8',
    shirtDark: '#0d4ea3',
    shorts: '#f2f2f2',
    socks: '#1d7fe8',
    attackX: -1, // attacks the left-hand goal.
  },
};

// Physics and feel tuning. Speeds are canvas pixels per second.
export const TUNE = {
  playerRadius: 15,
  ballRadius: 9,
  walkSpeed: 235,
  sprintSpeed: 315,
  accel: 1500,
  friction: 0.92,
  ballFriction: 0.985,
  ballMaxSpeed: 950,
  passSpeed: 520,
  shootSpeed: 680,
  shootChargeMax: 0.9,
  tackleRadius: 42,
  tackleCooldown: 0.9,
  staminaMax: 100,
  staminaDrain: 26,
  staminaRegen: 15,
  staminaSprintMin: 12,
  keeperSpeed: 265,
  keeperReach: 62,
  aiReaction: 0.12,
  goalPauseSeconds: 2.6,
  deadBallSeconds: 1.4,
  kickoffSeconds: 1.0,
};

// Starting spots, relative to a team's own half. The goalkeeper is index 0,
// the rest are outfielders. Spots are given as fractions of the pitch.
export const FORMATION = [
  { x: 0.05, y: 0.5 }, // goalkeeper, hugging his own goal line.
  { x: 0.28, y: 0.22 }, // right back.
  { x: 0.28, y: 0.78 }, // left back.
  { x: 0.48, y: 0.5 }, // central midfielder.
  { x: 0.62, y: 0.5 }, // striker.
];

// Small seeded RNG so screenshot presets and replays are repeatable.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
