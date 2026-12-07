// Volcano Cup — physics: the ball, the players and the tackles.
// Pure movement math: no rendering, no match rules, no AI decisions here.

import { CENTER_X, CENTER_Y, GOAL_MOUTH_HALF, PITCH, TEAMS, TUNE } from './config.js';

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// A player on the pitch: position, velocity, facing, stamina, team role.
export function makePlayer(team, index, x, y) {
  return {
    team,
    index,
    number: index + 1,
    isKeeper: index === 0,
    x,
    y,
    vx: 0,
    vy: 0,
    facingX: TEAMS[team].attackX, // toward the goal this team attacks.
    facingY: 0,
    stamina: TUNE.staminaMax,
    sprinting: false,
    tackleTimer: 0,
    stumbleTimer: 0,
    decideTimer: 0, // AI shoot/pass decisions are paced, not per-tick rolls.
    hasBall: false,
    homeX: x,
    homeY: y,
  };
}

export function makeBall() {
  return {
    x: CENTER_X,
    y: CENTER_Y,
    vx: 0,
    vy: 0,
    z: 0, // height above the pitch; shots rise, then fall back.
    vz: 0,
    owner: null, // the player dribbling it, or null while it travels free.
    spin: 0,
    lastTouch: null,
  };
}

// Move a player toward a target point, honouring stamina while sprinting.
// A non-finite target is ignored: one bad value must never poison a player.
export function movePlayerToward(player, tx, ty, dt, sprint) {
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
  const dx = tx - player.x;
  const dy = ty - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) {
    applyPlayerFriction(player, dt);
    return;
  }
  const wantSprint = sprint && player.stamina > TUNE.staminaSprintMin;
  const speed = wantSprint ? TUNE.sprintSpeed : TUNE.walkSpeed;
  const nx = dx / dist;
  const ny = dy / dist;
  player.vx += nx * TUNE.accel * dt;
  player.vy += ny * TUNE.accel * dt;
  const v = Math.hypot(player.vx, player.vy);
  if (v > speed) {
    player.vx = (player.vx / v) * speed;
    player.vy = (player.vy / v) * speed;
  }
  player.facingX = nx;
  player.facingY = ny;
  player.sprinting = wantSprint && v > TUNE.walkSpeed * 0.9;
  if (player.sprinting) {
    player.stamina = Math.max(0, player.stamina - TUNE.staminaDrain * dt);
  } else {
    player.stamina = Math.min(TUNE.staminaMax, player.stamina + TUNE.staminaRegen * dt);
  }
}

// Direct velocity control for the human player (WASD / arrows).
export function movePlayerByVector(player, mx, my, dt, sprint) {
  if (mx === 0 && my === 0) {
    applyPlayerFriction(player, dt);
    player.sprinting = false;
    player.stamina = Math.min(TUNE.staminaMax, player.stamina + TUNE.staminaRegen * dt);
    return;
  }
  const wantSprint = sprint && player.stamina > TUNE.staminaSprintMin;
  const speed = wantSprint ? TUNE.sprintSpeed : TUNE.walkSpeed;
  player.vx += mx * TUNE.accel * dt;
  player.vy += my * TUNE.accel * dt;
  const v = Math.hypot(player.vx, player.vy);
  if (v > speed) {
    player.vx = (player.vx / v) * speed;
    player.vy = (player.vy / v) * speed;
  }
  player.facingX = mx;
  player.facingY = my;
  player.sprinting = wantSprint && v > TUNE.walkSpeed * 0.9;
  if (player.sprinting) {
    player.stamina = Math.max(0, player.stamina - TUNE.staminaDrain * dt);
  } else {
    player.stamina = Math.min(TUNE.staminaMax, player.stamina + TUNE.staminaRegen * dt);
  }
}

export function applyPlayerFriction(player, dt) {
  const f = Math.pow(TUNE.friction, dt * 60);
  player.vx *= f;
  player.vy *= f;
  if (Math.hypot(player.vx, player.vy) < 4) {
    player.vx = 0;
    player.vy = 0;
  }
}

export function integratePlayer(player, dt) {
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.x = clamp(player.x, PITCH.left + 8, PITCH.right - 8);
  player.y = clamp(player.y, PITCH.top + 8, PITCH.bottom - 8);
  if (player.tackleTimer > 0) player.tackleTimer -= dt;
  if (player.stumbleTimer > 0) player.stumbleTimer -= dt;
}

// The ball rolls, slows, rises on shots and falls back to the grass.
export function integrateBall(ball, dt) {
  if (ball.owner) {
    const p = ball.owner;
    const fx = Number.isFinite(p.facingX) ? p.facingX : TEAMS[p.team].attackX;
    const fy = Number.isFinite(p.facingY) ? p.facingY : 0;
    ball.x = p.x + fx * (TUNE.playerRadius + TUNE.ballRadius + 2);
    ball.y = p.y + fy * (TUNE.playerRadius + TUNE.ballRadius + 2);
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    return;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  if (ball.z > 0) ball.vz -= 520 * dt;
  if (ball.z <= 0) {
    ball.z = 0;
    if (ball.vz < 0) ball.vz = -ball.vz * 0.35;
    if (Math.abs(ball.vz) < 30) ball.vz = 0;
  }
  const f = Math.pow(TUNE.ballFriction, dt * 60);
  ball.vx *= f;
  ball.vy *= f;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 6) {
    ball.vx = 0;
    ball.vy = 0;
  }
  ball.spin += speed * dt * 0.02;
}

// Kick the ball free in a direction. Power 0..1 scales the speed.
export function kickBall(ball, fromX, fromY, dirX, dirY, power, rise) {
  const len = Math.hypot(dirX, dirY) || 1;
  const speed = TUNE.passSpeed + (TUNE.shootSpeed - TUNE.passSpeed) * clamp(power, 0, 1);
  ball.owner = null;
  ball.vx = (dirX / len) * speed;
  ball.vy = (dirY / len) * speed;
  ball.vz = rise ? 260 + 320 * power : 0;
  ball.x = fromX + (dirX / len) * (TUNE.playerRadius + TUNE.ballRadius + 4);
  ball.y = fromY + (dirY / len) * (TUNE.playerRadius + TUNE.ballRadius + 4);
}

// A tackle lunges at the ball carrier; on success the ball pops loose.
export function tryTackle(tackler, ball, random) {
  if (tackler.tackleTimer > 0 || tackler.stumbleTimer > 0) return false;
  if (!ball.owner || ball.owner.team === tackler.team) return false;
  const d = distance(tackler.x, tackler.y, ball.x, ball.y);
  if (d > TUNE.tackleRadius) return false;
  tackler.tackleTimer = TUNE.tackleCooldown;
  const carrier = ball.owner;
  carrier.stumbleTimer = 0.45;
  const angle = Math.atan2(ball.y - tackler.y, ball.x - tackler.x) + (random() - 0.5) * 1.2;
  ball.owner = null;
  ball.vx = Math.cos(angle) * 320;
  ball.vy = Math.sin(angle) * 320;
  ball.vz = 60;
  ball.lastTouch = tackler.team;
  return true;
}

// Is the ball inside a goal mouth? The mouths open beyond the pitch edges.
// A goal is judged where the ball crosses the goal line, not at the back of
// the net: a shot from point-blank range at a steep angle crosses the line
// inside the mouth and only leaves it deeper in, so the line is the judge.
export function ballInGoal(ball) {
  const inMouth = Math.abs(ball.y - CENTER_Y) < GOAL_MOUTH_HALF;
  if (!inMouth) return null;
  if (ball.x < PITCH.left) return 'away'; // home's goal, away scores.
  if (ball.x > PITCH.right) return 'home'; // away's goal, home scores.
  return null;
}
