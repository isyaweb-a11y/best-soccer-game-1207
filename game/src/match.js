// Volcano Cup — match: the state machine that turns physics into soccer.
// Kickoff, goals, throw-ins, corners, goal kicks, the clock and full time.
// One file, one job: it owns the score, the clock and the phase of play.

import {
  CENTER_X,
  CENTER_Y,
  FORMATION,
  GOAL_MOUTH_HALF,
  MATCH_SECONDS,
  PITCH,
  TEAM_SIZE,
  TEAMS,
  TUNE,
} from './config.js';
import { ballInGoal, clamp, distance, makeBall, makePlayer } from './physics.js';

export const PHASE = {
  TITLE: 'title',
  KICKOFF: 'kickoff',
  PLAY: 'play',
  DEAD_BALL: 'deadball',
  GOAL: 'goal',
  FULL_TIME: 'fulltime',
};

export class Match {
  constructor(random) {
    this.random = random;
    this.reset();
  }

  reset() {
    this.players = [];
    for (const teamKey of ['home', 'away']) {
      const team = TEAMS[teamKey];
      for (let i = 0; i < TEAM_SIZE; i++) {
        const spot = FORMATION[i];
        const x = team.attackX === 1
          ? PITCH.left + spot.x * (PITCH.right - PITCH.left)
          : PITCH.right - spot.x * (PITCH.right - PITCH.left);
        const y = PITCH.top + spot.y * (PITCH.bottom - PITCH.top);
        this.players.push(makePlayer(teamKey, i, x, y));
      }
    }
    this.ball = makeBall();
    this.score = { home: 0, away: 0 };
    this.shots = { home: 0, away: 0 };
    this.possession = { home: 0, away: 0 };
    this.clock = MATCH_SECONDS;
    this.phase = PHASE.TITLE;
    this.phaseTimer = 0;
    this.playTime = 0; // seconds of open play since the last kick-off.
    this.lastScorer = null;
    this.goalBanner = '';
    this.deadBall = null; // { kind, team, x, y } while play is stopped.
    this.kickoffTeam = 'home';
    this.events = []; // human-readable log, newest last, for tests and the HUD.
    this.goalFlash = 0;
  }

  startMatch() {
    this.reset();
    this.phase = PHASE.KICKOFF;
    this.phaseTimer = TUNE.kickoffSeconds;
    this.kickoffTeam = 'home';
    this.placeKickoff('home');
    this.log('Kick-off! Ember Strikers get us going.');
  }

  log(text) {
    this.events.push({ t: this.clock, text });
    if (this.events.length > 40) this.events.shift();
  }

  placeKickoff(team) {
    for (const p of this.players) {
      const spot = FORMATION[p.index];
      const side = TEAMS[p.team];
      const x = side.attackX === 1
        ? PITCH.left + spot.x * (PITCH.right - PITCH.left)
        : PITCH.right - spot.x * (PITCH.right - PITCH.left);
      const y = PITCH.top + spot.y * (PITCH.bottom - PITCH.top);
      p.x = x;
      p.y = y;
      p.vx = 0;
      p.vy = 0;
      p.hasBall = false;
      p.stumbleTimer = 0;
      p.tackleTimer = 0;
    }
    // The kickoff taker stands over the ball at the centre spot.
    const taker = this.players.find((p) => p.team === team && p.index === 4);
    taker.x = CENTER_X - TEAMS[team].attackX * 26;
    taker.y = CENTER_Y;
    const mate = this.players.find((p) => p.team === team && p.index === 3);
    mate.x = CENTER_X - TEAMS[team].attackX * 60;
    mate.y = CENTER_Y + 46;
    // Nobody else crowds the centre spot: every other player stands in his
    // own half, at least 170px from the spot, as the laws demand at a kick-off.
    for (const p of this.players) {
      if (p === taker || p === mate) continue;
      const d = distance(p.x, p.y, CENTER_X, CENTER_Y);
      if (d < 170) {
        const ownHalf = -TEAMS[p.team].attackX; // +1 is the right half, -1 the left.
        p.x = CENTER_X + ownHalf * 170;
      }
    }
    this.ball.x = CENTER_X;
    this.ball.y = CENTER_Y;
    this.ball.z = 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.owner = taker;
    taker.hasBall = true;
    this.ball.lastTouch = team;
    this.playTime = 0;
  }

  // The per-tick update for the match rules. `world` carries the players,
  // the ball and the controlled player; this method only reads and writes
  // match state, never input or rendering.
  update(dt, world) {
    if (this.phase === PHASE.TITLE || this.phase === PHASE.FULL_TIME) return;
    if (this.goalFlash > 0) this.goalFlash -= dt;

    if (this.phase === PHASE.KICKOFF) {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = PHASE.PLAY;
      }
      return;
    }

    if (this.phase === PHASE.GOAL) {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.kickoffTeam = this.lastScorer === 'home' ? 'away' : 'home';
        this.placeKickoff(this.kickoffTeam);
        this.phase = PHASE.KICKOFF;
        this.phaseTimer = TUNE.kickoffSeconds;
      }
      return;
    }

    if (this.phase === PHASE.DEAD_BALL) {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.resumeDeadBall();
        this.phase = PHASE.PLAY;
      }
      return;
    }

    // PLAY: the clock runs, and possession is tallied for the stats line.
    this.clock -= dt;
    this.playTime += dt;
    if (this.ball.owner) {
      this.possession[this.ball.owner.team] += dt;
    }
    if (this.clock <= 0) {
      this.clock = 0;
      this.phase = PHASE.FULL_TIME;
      this.ball.owner = null;
      this.log(`Full time — ${TEAMS.home.name} ${this.score.home}, ${TEAMS.away.name} ${this.score.away}.`);
      return;
    }

    // A goal ends the phase at once; the ball may cross the line in the air.
    const scorer = ballInGoal(this.ball);
    if (scorer) {
      this.onGoal(scorer);
      return;
    }

    // Out of bounds: throw-in off a sideline, corner or goal kick off a goal line.
    // A ball crossing a goal line inside the mouth is not out: it is heading
    // into the goal, and ballInGoal above scores it at the back of the net.
    const b = this.ball;
    if (!b.owner && (b.x < PITCH.left || b.x > PITCH.right || b.y < PITCH.top || b.y > PITCH.bottom)) {
      const crossingInMouth =
        (b.x < PITCH.left || b.x > PITCH.right) && Math.abs(b.y - CENTER_Y) < GOAL_MOUTH_HALF;
      if (!crossingInMouth) this.onOutOfBounds();
    }
  }

  onGoal(scorer) {
    this.score[scorer] += 1;
    this.lastScorer = scorer;
    this.goalFlash = 1.2;
    this.goalBanner = `GOAL! ${TEAMS[scorer].name} ${this.score.home}–${this.score.away}`;
    this.log(this.goalBanner);
    this.phase = PHASE.GOAL;
    this.phaseTimer = TUNE.goalPauseSeconds;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.owner = null;
    this.ball.x = clamp(this.ball.x, PITCH.left - 10, PITCH.right + 10);
  }

  onOutOfBounds() {
    const b = this.ball;
    const lastTouch = b.lastTouch || 'home';
    const other = lastTouch === 'home' ? 'away' : 'home';
    if (b.y < PITCH.top || b.y > PITCH.bottom) {
      // Throw-in for the team that did not touch it last.
      const x = clamp(b.x, PITCH.left + 30, PITCH.right - 30);
      const y = b.y < PITCH.top ? PITCH.top + 6 : PITCH.bottom - 6;
      this.deadBall = { kind: 'Throw-in', team: other, x, y };
      this.log(`Throw-in, ${TEAMS[other].name}.`);
    } else if (b.x < PITCH.left) {
      // Crossed the home goal line outside the mouth.
      if (lastTouch === 'away') {
        this.deadBall = { kind: 'Corner', team: 'away', x: PITCH.left + 24, y: b.y < CENTER_Y ? PITCH.top + 24 : PITCH.bottom - 24 };
        this.log('Corner for Tide Rovers.');
      } else {
        this.deadBall = { kind: 'Goal kick', team: 'home', x: PITCH.left + 90, y: CENTER_Y };
        this.log('Goal kick for Ember Strikers.');
      }
    } else {
      if (lastTouch === 'home') {
        this.deadBall = { kind: 'Corner', team: 'home', x: PITCH.right - 24, y: b.y < CENTER_Y ? PITCH.top + 24 : PITCH.bottom - 24 };
        this.log('Corner for Ember Strikers.');
      } else {
        this.deadBall = { kind: 'Goal kick', team: 'away', x: PITCH.right - 90, y: CENTER_Y };
        this.log('Goal kick for Tide Rovers.');
      }
    }
    this.phase = PHASE.DEAD_BALL;
    this.phaseTimer = TUNE.deadBallSeconds;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.owner = null;
  }

  resumeDeadBall() {
    const db = this.deadBall;
    if (!db) return;
    // The nearest outfielder of the awarded team takes the restart.
    const candidates = this.players.filter((p) => p.team === db.team && !p.isKeeper);
    let taker = candidates[0];
    let best = Infinity;
    for (const p of candidates) {
      const d = distance(p.x, p.y, db.x, db.y);
      if (d < best) {
        best = d;
        taker = p;
      }
    }
    taker.x = db.x;
    taker.y = db.y;
    taker.vx = 0;
    taker.vy = 0;
    this.ball.x = db.x;
    this.ball.y = db.y;
    this.ball.z = 0;
    this.ball.owner = taker;
    taker.hasBall = true;
    this.ball.lastTouch = db.team;
    this.deadBall = null;
  }

  // The clock as a "MM:SS" string, counting down from 02:00.
  clockText() {
    const total = Math.max(0, Math.ceil(this.clock));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  resultText() {
    if (this.score.home > this.score.away) return 'Ember Strikers win the Volcano Cup!';
    if (this.score.away > this.score.home) return 'Tide Rovers win the Volcano Cup!';
    return 'A draw under the volcano — honours even.';
  }

  possessionText() {
    const total = this.possession.home + this.possession.away;
    if (total < 1) return 'Possession —';
    const homePct = Math.round((this.possession.home / total) * 100);
    return `Possession ${homePct}% – ${100 - homePct}%`;
  }
}
