// Volcano Cup — main: the game loop and the wiring between the modules.
// Owns the canvas, the input, the sounds, the human player and the demo
// autopilot, and the ?shot= presets the screenshots are taken from.

import { CANVAS_HEIGHT, CANVAS_WIDTH, CENTER_X, CENTER_Y, GOAL_MOUTH_HALF, PITCH, TEAMS, TUNE, mulberry32 } from './config.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { Match, PHASE } from './match.js';
import { driveAiPlayer, pickPassTarget } from './ai.js';
import { Renderer } from './render.js';
import { clamp, distance, integrateBall, integratePlayer, kickBall, movePlayerByVector, tryTackle } from './physics.js';

const params = new URLSearchParams(window.location.search);
const AUTOPILOT = params.get('auto') === '1';
const SHOT = params.get('shot') || '';
const SEED = Number(params.get('seed') || '20261207');
const FAST = Number(params.get('fast') || '1');

const canvas = document.getElementById('game');
canvas.width = CANVAS_WIDTH;
canvas.height = CANVAS_HEIGHT;

const random = mulberry32(SEED);
const match = new Match(random);
const input = new Input(canvas);
const sounds = new SoundBank();
const renderer = new Renderer(canvas, random);

const game = {
  match,
  // Getters, not snapshots: Match.reset() rebuilds the players and the ball
  // on every kick-off, so these must always read the match's current ones.
  get players() { return match.players; },
  get ball() { return match.ball; },
  controlled: null,
  autopilot: AUTOPILOT,
  paused: false,
  frozen: false, // screenshot presets hold the scene still for the shutter.
  shotCharge: 0,
  charging: false,
  errors: [],
};

window.addEventListener('error', (event) => {
  game.errors.push(String(event.message || event.error || 'unknown error'));
});

// The human drives the home outfielder nearest the ball; Q cycles to the
// next nearest, and the game re-picks automatically when the ball changes
// hands or the controlled player is beaten.
function pickControlled() {
  const ball = match.ball;
  const candidates = match.players.filter((p) => p.team === 'home' && !p.isKeeper);
  let best = candidates[0];
  let bestD = Infinity;
  for (const p of candidates) {
    const d = distance(p.x, p.y, ball.x, ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  game.controlled = best;
}

function cycleControlled() {
  const candidates = match.players
    .filter((p) => p.team === 'home' && !p.isKeeper)
    .sort((a, b) => distance(a.x, a.y, match.ball.x, match.ball.y) - distance(b.x, b.y, match.ball.x, match.ball.y));
  const i = candidates.indexOf(game.controlled);
  game.controlled = candidates[(i + 1) % candidates.length];
}

// Human actions on the ball: a charged shot toward the goal (or the mouse
// click), a pass to the best teammate, a tackle when defending.
function humanShoot(power) {
  const ball = match.ball;
  const goalX = PITCH.right;
  let tx = goalX;
  let ty = CENTER_Y + (random() - 0.5) * GOAL_MOUTH_HALF * 1.2;
  if (input.mouseDown || input.mouseClicked) {
    tx = input.mouseX;
    ty = input.mouseY;
  }
  const dGoal = distance(game.controlled.x, game.controlled.y, goalX, CENTER_Y);
  match.shots.home += 1;
  kickBall(ball, game.controlled.x, game.controlled.y, tx - game.controlled.x, ty - game.controlled.y, clamp(power, 0.25, 1), dGoal < 420);
  ball.lastTouch = 'home';
  sounds.kick(power);
  void dGoal;
}

function humanPass() {
  const ball = match.ball;
  const mates = match.players.filter((p) => p.team === 'home');
  const target = pickPassTarget(game.controlled, mates, ball, random);
  if (!target) return;
  const lead = 0.25;
  kickBall(ball, game.controlled.x, game.controlled.y,
    target.x + target.vx * lead - game.controlled.x,
    target.y + target.vy * lead - game.controlled.y, 0.35, false);
  ball.lastTouch = 'home';
  sounds.pass();
}

function driveHuman(dt) {
  const p = game.controlled;
  if (!p || match.phase !== PHASE.PLAY) return;
  if (p.stumbleTimer > 0) return;
  const move = input.moveVector();
  const sprint = input.isHeld('shift');
  movePlayerByVector(p, move.x, move.y, dt, sprint);

  const hasBall = match.ball.owner === p;
  if (hasBall) {
    if (input.isHeld(' ')) {
      game.charging = true;
      game.shotCharge = Math.min(TUNE.shootChargeMax, game.shotCharge + dt * 1.4);
    } else if (game.charging) {
      humanShoot(0.35 + game.shotCharge);
      game.charging = false;
      game.shotCharge = 0;
    }
    if (input.wasPressed('z', 'c')) humanPass();
    if (input.wasPressed('x')) humanShoot(0.7);
  } else {
    // Defending: Space lunges for the ball, X tackles, click switches to
    // the player nearest the click.
    if (input.wasPressed(' ') || input.wasPressed('x')) {
      if (tryTackle(p, match.ball, random)) sounds.kick(0.4);
    }
    if (input.mouseClicked) {
      const candidates = match.players.filter((q) => q.team === 'home' && !q.isKeeper);
      let best = candidates[0];
      let bestD = Infinity;
      for (const q of candidates) {
        const d = distance(q.x, q.y, input.mouseX, input.mouseY);
        if (d < bestD) {
          bestD = d;
          best = q;
        }
      }
      if (bestD < 120) game.controlled = best;
    }
  }
  if (input.wasPressed('q')) cycleControlled();
}

// One simulation tick: input, AI, physics, then the match rules.
function step(dt) {
  const m = match;
  if (m.phase === PHASE.TITLE || m.phase === PHASE.FULL_TIME) {
    // The crowd still idles and the ball rests at the centre spot.
    return;
  }

  if (m.phase === PHASE.PLAY) {
    if (game.autopilot) {
      for (const p of m.players) {
        const action = driveAiPlayer(p, game, dt, random);
        if (action === 'shoot') {
          m.shots[p.team] += 1;
          sounds.kick(0.8);
        }
        if (action === 'pass') sounds.pass();
      }
    } else {
      driveHuman(dt);
      for (const p of m.players) {
        if (p === game.controlled) continue;
        const action = driveAiPlayer(p, game, dt, random);
        if (action === 'shoot') {
          m.shots[p.team] += 1;
          sounds.kick(0.8);
        }
        if (action === 'pass') sounds.pass();
      }
      // Auto-switch: when the other team wins the ball, control jumps to
      // the home player nearest it.
      if (m.ball.owner && m.ball.owner.team === 'away') {
        const nearest = m.players
          .filter((p) => p.team === 'home' && !p.isKeeper)
          .sort((a, b) => distance(a.x, a.y, m.ball.x, m.ball.y) - distance(b.x, b.y, m.ball.x, m.ball.y))[0];
        if (nearest !== game.controlled) game.controlled = nearest;
      }
    }

    // A loose ball is picked up by the first player who reaches it.
    if (!m.ball.owner) {
      for (const p of m.players) {
        if (p.stumbleTimer > 0) continue;
        const d = distance(p.x, p.y, m.ball.x, m.ball.y);
        const reach = TUNE.playerRadius + TUNE.ballRadius + 4;
        if (d < reach && m.ball.z < 26) {
          m.ball.owner = p;
          p.hasBall = true;
          m.ball.lastTouch = p.team;
          break;
        }
      }
    }
    for (const p of m.players) p.hasBall = m.ball.owner === p;

    // Keep the ball inside the arena: it bounces off the stands' boards,
    // except through a goal mouth, where the match rules take over.
    const b = m.ball;
    if (!b.owner && b.z < 40) {
      const inMouth = Math.abs(b.y - CENTER_Y) < GOAL_MOUTH_HALF;
      if ((b.y < PITCH.top || b.y > PITCH.bottom) && !inMouth) {
        b.y = clamp(b.y, PITCH.top + TUNE.ballRadius, PITCH.bottom - TUNE.ballRadius);
        b.vy = -b.vy * 0.6;
        sounds.bounce();
      }
    }
  }

  for (const p of m.players) integratePlayer(p, dt);
  integrateBall(m.ball, dt);

  const phaseBefore = m.phase;
  m.update(dt, game);
  if (m.phase === PHASE.GOAL && phaseBefore !== PHASE.GOAL) {
    sounds.cheer();
    sounds.goalHorn();
    sounds.whistle(false);
  }
  if (m.phase === PHASE.FULL_TIME && phaseBefore !== PHASE.FULL_TIME) {
    sounds.whistle(true);
  }
  if (m.phase === PHASE.KICKOFF && phaseBefore === PHASE.GOAL) {
    sounds.whistle(false);
  }
}

// Screenshot presets: deterministic scenes, each a real render of the game.
// ?shot=kickoff — the opening whistle, 0–0, 02:00 on the clock.
// ?shot=attack — mid-match, 1–0, the ball at the edge of the Tide box.
// ?shot=goal — the celebration: GOAL! banner, confetti, a roaring crowd.
// ?shot=fulltime — the final whistle, 3–2, the result screen.
function applyShotPreset() {
  if (!SHOT) return;
  match.startMatch();
  if (SHOT === 'kickoff') {
    match.phase = PHASE.KICKOFF;
    match.phaseTimer = 999; // hold the kickoff pose for the shutter.
    pickControlled();
    return;
  }
  if (SHOT === 'attack') {
    match.phase = PHASE.PLAY;
    match.clock = 72;
    match.score.home = 1;
    match.score.away = 0;
    // The scene holds still for the shutter: the attack is a moment, not
    // a match the autopilot plays on from.
    game.frozen = true;
    const striker = match.players.find((p) => p.team === 'home' && p.index === 4);
    striker.x = PITCH.right - 260;
    striker.y = CENTER_Y - 60;
    striker.facingX = 1;
    match.ball.owner = striker;
    striker.hasBall = true;
    // The ball rides at the striker's feet: the scene is frozen, so the
    // simulation never snaps it there on its own.
    match.ball.x = striker.x + TUNE.playerRadius + TUNE.ballRadius + 2;
    match.ball.y = striker.y;
    const foe = match.players.find((p) => p.team === 'away' && p.index === 2);
    foe.x = PITCH.right - 200;
    foe.y = CENTER_Y + 30;
    const keeper = match.players.find((p) => p.team === 'away' && p.isKeeper);
    keeper.x = PITCH.right - 40;
    keeper.y = CENTER_Y + 20;
    pickControlled();
    game.controlled = striker;
    return;
  }
  if (SHOT === 'goal') {
    match.phase = PHASE.GOAL;
    match.phaseTimer = 999; // hold the celebration for the shutter.
    match.clock = 58;
    match.score.home = 2;
    match.score.away = 1;
    match.lastScorer = 'home';
    match.goalBanner = 'GOAL! Ember Strikers 2–1';
    match.goalFlash = 999;
    match.ball.x = PITCH.right + 12;
    match.ball.y = CENTER_Y - 20;
    match.ball.owner = null;
    pickControlled();
    return;
  }
  if (SHOT === 'fulltime') {
    match.phase = PHASE.FULL_TIME;
    match.clock = 0;
    match.score.home = 3;
    match.score.away = 2;
    match.shots.home = 11;
    match.shots.away = 8;
    match.possession.home = 64;
    match.possession.away = 56;
    pickControlled();
  }
}

// The main loop: fixed-step simulation, render every frame.
let last = performance.now();
let acc = 0;
function frame(now) {
  const dtMs = Math.min(100, now - last);
  last = now;
  acc += dtMs / 1000;
  const fixed = 1 / 60;
  let guard = 0;
  while (acc >= fixed && guard < 8 && !game.frozen) {
    for (let i = 0; i < FAST; i++) step(fixed);
    acc -= fixed;
    guard++;
  }
  if (guard >= 8) acc = 0;

  // Global keys, handled once per frame.
  if (input.wasPressed('enter')) {
    sounds.ensure();
    if (match.phase === PHASE.TITLE) {
      match.startMatch();
      pickControlled();
    } else if (match.phase === PHASE.FULL_TIME) {
      match.startMatch();
      pickControlled();
    }
  }
  if (input.wasPressed('r') && match.phase === PHASE.FULL_TIME) {
    match.startMatch();
    pickControlled();
  }
  if (input.wasPressed('p') && match.phase !== PHASE.TITLE && match.phase !== PHASE.FULL_TIME) {
    game.paused = !game.paused;
  }
  if (input.wasPressed('m')) {
    sounds.ensure();
    sounds.setMuted(!sounds.muted);
  }
  if (input.mouseClicked && match.phase === PHASE.TITLE) {
    sounds.ensure();
    match.startMatch();
    pickControlled();
  }

  if (!game.paused) {
    renderer.draw(game, dtMs / 1000);
  }
  input.consume();
  requestAnimationFrame(frame);
}

// Test and tooling hooks: the autopilot and the screenshots read the game
// through this object, never through the DOM.
window.__volcano = {
  game,
  match,
  start: () => {
    if (match.phase === PHASE.TITLE) {
      match.startMatch();
      pickControlled();
    }
  },
  state: () => ({
    phase: match.phase,
    clock: match.clock,
    score: { ...match.score },
    shots: { ...match.shots },
    ball: { x: match.ball.x, y: match.ball.y, owner: match.ball.owner ? match.ball.owner.team : null },
    events: match.events.map((e) => e.text),
    errors: [...game.errors],
  }),
};

applyShotPreset();
if (AUTOPILOT && !SHOT) {
  match.startMatch();
  pickControlled();
}
requestAnimationFrame(frame);
