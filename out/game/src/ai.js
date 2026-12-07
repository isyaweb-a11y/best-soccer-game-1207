// Volcano Cup — AI: the brains of every player the human is not driving.
// Teammates hold a shape and make runs; opponents press, tackle and shoot;
// goalkeepers guard their line and dive at shots. One file, one job.

import {
  CENTER_X,
  CENTER_Y,
  FORMATION,
  GOAL_MOUTH_HALF,
  PITCH,
  TEAM_SIZE,
  TEAMS,
  TUNE,
} from './config.js';
import { clamp, distance, kickBall, movePlayerToward, tryTackle } from './physics.js';

function goalX(team) {
  return team === 'home' ? PITCH.right : PITCH.left;
}

function ownGoalX(team) {
  return team === 'home' ? PITCH.left : PITCH.right;
}

function opponentGoalCenter(team) {
  return { x: goalX(team), y: CENTER_Y };
}

// Where a player should stand when his team does not have the ball, in
// absolute pitch coordinates. The shape shifts with the ball, like a real
// side shuffling across.
export function homePosition(player, ball) {
  const spot = FORMATION[player.index];
  const team = TEAMS[player.team];
  const dir = team.attackX; // +1 home attacks right, -1 away attacks left.
  const baseX = dir === 1
    ? PITCH.left + spot.x * (PITCH.right - PITCH.left)
    : PITCH.right - spot.x * (PITCH.right - PITCH.left);
  const baseY = PITCH.top + spot.y * (PITCH.bottom - PITCH.top);
  if (player.isKeeper) return { x: ownGoalX(player.team) + dir * 26, y: CENTER_Y };
  // The whole shape leans toward the ball, more so the closer it is.
  const lean = 0.32;
  const x = baseX + (ball.x - CENTER_X) * lean * 0.45;
  const y = baseY + (ball.y - CENTER_Y) * lean * 0.5;
  return { x: clamp(x, PITCH.left + 20, PITCH.right - 20), y: clamp(y, PITCH.top + 20, PITCH.bottom - 20) };
}

// Pick the best teammate to pass to: open, ahead of the ball, up the pitch.
export function pickPassTarget(passer, teammates, ball, random) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate === passer || mate.isKeeper) continue;
    const d = distance(passer.x, passer.y, mate.x, mate.y);
    if (d < 60 || d > 520) continue;
    const forward = (mate.x - passer.x) * TEAMS[passer.team].attackX;
    const score = forward * 0.9 - d * 0.25 + random() * 30;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

// Should this player shoot? Close to goal, with a lane, or from distance
// when the angle is good.
export function shouldShoot(player, ball, random) {
  const goal = opponentGoalCenter(player.team);
  const d = distance(player.x, player.y, goal.x, goal.y);
  if (d < 190) return random() < 0.55;
  if (d < 320) return random() < 0.18;
  return random() < 0.03;
}

// Drive one AI-controlled player for a tick. Returns 'shoot' | 'pass' | null
// when the player acts on the ball, so match.js can play the sound.
export function driveAiPlayer(player, world, dt, random) {
  const { ball, players, controlled } = world;
  if (player.stumbleTimer > 0) return null;
  const team = TEAMS[player.team];
  const foes = players.filter((p) => p.team !== player.team);
  const mates = players.filter((p) => p.team === player.team);
  const hasBall = ball.owner === player;

  if (player.isKeeper) {
    return driveKeeper(player, world, dt, random);
  }

  if (hasBall) {
    const goal = opponentGoalCenter(player.team);
    const dGoal = distance(player.x, player.y, goal.x, goal.y);
    // Dribble up the pitch. When a presser closes in, dodge to one side —
    // always the same side for this player, so the run stays committed
    // instead of jittering back and forth.
    let tx = player.x + team.attackX * 130;
    let ty = player.y;
    const presser = nearestPlayer(player, foes);
    const pressed = presser && distance(player.x, player.y, presser.x, presser.y) < 60;
    if (pressed) {
      const side = player.index % 2 === 0 ? -1 : 1;
      tx = player.x + team.attackX * 100;
      ty = player.y + side * 110;
    }
    // Shoot when in range; pass when pressed and a mate is open. Decisions
    // are paced: a per-tick probability would fire within a fraction of a
    // second, so the carrier decides about once a second at most. Point
    // blank, though, he finishes at once instead of walking the ball in.
    player.decideTimer -= dt;
    if (dGoal < 140 && shouldShoot(player, ball, random)) {
      const aimY = CENTER_Y + (random() - 0.5) * GOAL_MOUTH_HALF * 1.4;
      kickBall(ball, player.x, player.y, goal.x - player.x, aimY - player.y, 0.9, true);
      ball.lastTouch = player.team;
      player.hasBall = false;
      return 'shoot';
    }
    if (player.decideTimer <= 0) {
      player.decideTimer = 0.5 + random() * 0.6;
      if (dGoal < 300 && shouldShoot(player, ball, random)) {
        const aimY = CENTER_Y + (random() - 0.5) * GOAL_MOUTH_HALF * 1.4;
        const power = clamp(1 - dGoal / 700, 0.35, 1);
        kickBall(ball, player.x, player.y, goal.x - player.x, aimY - player.y, power, true);
        ball.lastTouch = player.team;
        player.hasBall = false;
        return 'shoot';
      }
      if (pressed && random() < 0.75) {
        const target = pickPassTarget(player, mates, ball, random);
        if (target) {
          const lead = 0.25;
          const px = target.x + target.vx * lead - player.x;
          const py = target.y + target.vy * lead - player.y;
          kickBall(ball, player.x, player.y, px, py, 0.35, false);
          ball.lastTouch = player.team;
          player.hasBall = false;
          return 'pass';
        }
      }
    }
    movePlayerToward(player, clamp(tx, PITCH.left + 16, PITCH.right - 16), clamp(ty, PITCH.top + 16, PITCH.bottom - 16), dt, dGoal > 320);
    return null;
  }

  // Off the ball: the closest outfielder to a loose ball chases it.
  const myTeamHasBall = ball.owner && ball.owner.team === player.team;
  const ballFree = !ball.owner;
  if (ballFree || (ball.owner && ball.owner.team !== player.team)) {
    // In autopilot every player chases; in a human game the controlled
    // player is the human's job, so he never counts as the chaser.
    const chasers = mates.filter((m) => !m.isKeeper && (world.autopilot || m !== controlled));
    const closest = nearestPlayer(ball, chasers);
    const iAmChaser = closest === player;
    const ballComing = ballFree && Math.hypot(ball.vx, ball.vy) > 120;
    if (iAmChaser) {
      // Chase the carrier himself when he has it — the ball rides 26px in
      // front of him, so running at the ball alone always stays a step behind.
      // Meet a loose ball where it will be, not where it is. Right after a
      // kick-off the press walks in, so the taker gets a second to breathe.
      const pressSprint = !ball.owner || world.match.playTime > 1.2;
      if (ball.owner) {
        movePlayerToward(player, ball.owner.x, ball.owner.y, dt, pressSprint);
      } else {
        const lead = ballComing ? 0.3 : 0;
        movePlayerToward(player, ball.x + ball.vx * lead, ball.y + ball.vy * lead, dt, true);
      }
      const foe = ball.owner;
      if (foe) tryTackle(player, ball, random);
      return null;
    }
  }

  if (myTeamHasBall) {
    // Make a run: push up the pitch into space ahead of the ball.
    const spot = homePosition(player, ball);
    const runX = spot.x + team.attackX * 90;
    const runY = spot.y + (player.index % 2 === 0 ? -40 : 40);
    movePlayerToward(player, clamp(runX, PITCH.left + 20, PITCH.right - 20), clamp(runY, PITCH.top + 20, PITCH.bottom - 20), dt, false);
    return null;
  }

  // Defending shape: fall back toward our own goal, goal-side of the ball.
  const spot = homePosition(player, ball);
  const defendX = spot.x - team.attackX * 30;
  movePlayerToward(player, clamp(defendX, PITCH.left + 16, PITCH.right - 16), clamp(spot.y, PITCH.top + 16, PITCH.bottom - 16), dt, false);
  return null;
}

// The goalkeeper: shuffle along his line tracking the ball, come out for a
// loose ball in the box, and dive at a shot heading for his goal.
function driveKeeper(player, world, dt, random) {
  const { ball } = world;
  const team = TEAMS[player.team];
  const dir = team.attackX;
  const lineX = ownGoalX(player.team) + dir * 30;
  const ballClose = Math.abs(ball.x - ownGoalX(player.team)) < 240;
  const ballLoose = !ball.owner;
  const ballSpeed = Math.hypot(ball.vx, ball.vy);

  if (ballLoose && ballClose && ballSpeed < 500) {
    // Come off the line and smother it.
    movePlayerToward(player, ball.x, ball.y, dt, true);
    return null;
  }

  // Track the ball's height, clamped to the mouth, and step out slightly
  // when the ball is far away.
  const stepOut = clamp((Math.abs(ball.x - ownGoalX(player.team)) - 500) / 20, 0, 34);
  const targetX = lineX + dir * stepOut;
  const targetY = clamp(CENTER_Y + (ball.y - CENTER_Y) * 0.85, CENTER_Y - GOAL_MOUTH_HALF - 10, CENTER_Y + GOAL_MOUTH_HALF + 10);

  // An opponent dribbling at the keeper gets challenged: rush him and
  // tackle, or he will simply walk the ball over the line.
  const carrier = ball.owner && ball.owner.team !== player.team ? ball.owner : null;
  if (carrier && distance(player.x, player.y, carrier.x, carrier.y) < 120) {
    movePlayerToward(player, carrier.x, carrier.y, dt, true);
    tryTackle(player, ball, random);
    return null;
  }

  // A shot on target gets a dive: a burst toward the ball's line, and a
  // parry whenever the ball comes within reach — keepers save most shots.
  const shotAtMe = !ball.owner && ballSpeed > 300;
  if (shotAtMe) {
    const headingToGoal = (ball.vx > 0 && player.team === 'away') || (ball.vx < 0 && player.team === 'home');
    if (headingToGoal) {
      const timeToLine = Math.abs((ownGoalX(player.team) - ball.x) / (ball.vx || 1));
      const arriveY = ball.y + ball.vy * timeToLine;
      if (Math.abs(arriveY - CENTER_Y) < GOAL_MOUTH_HALF + 40 && timeToLine < 1.0) {
        movePlayerToward(player, targetX, clamp(arriveY, CENTER_Y - GOAL_MOUTH_HALF, CENTER_Y + GOAL_MOUTH_HALF), dt, true);
        if (distance(player.x, player.y, ball.x, ball.y) < TUNE.keeperReach && random() < 0.92) {
          // Parry it wide, toward the sidelines, so either side may win it.
          const away = team.attackX;
          kickBall(ball, player.x, player.y, away * 120, (random() < 0.5 ? -260 : 260), 0.6, true);
          ball.lastTouch = player.team;
          return 'pass';
        }
        return null;
      }
    }
  }
  // Smother anything that reaches the keeper at close range.
  if (!ball.owner && distance(player.x, player.y, ball.x, ball.y) < TUNE.keeperReach + 10) {
    const away = team.attackX;
    kickBall(ball, player.x, player.y, away * 120, (random() < 0.5 ? -260 : 260), 0.55, true);
    ball.lastTouch = player.team;
    return 'pass';
  }

  movePlayerToward(player, targetX, targetY, dt, false);
  return null;
}

function nearestPlayer(from, list) {
  let best = null;
  let bestD = Infinity;
  for (const p of list) {
    const d = distance(from.x, from.y, p.x, p.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

export { TEAM_SIZE };
