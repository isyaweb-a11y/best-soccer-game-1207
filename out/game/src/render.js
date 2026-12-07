// Volcano Cup — render: everything the eye sees, drawn on one canvas.
// The pitch and its markings, the stands and the crowd, the players and the
// ball, the scoreboard, the banners and the title and full-time screens.

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CENTER_X,
  CENTER_Y,
  GOAL_DEPTH,
  GOAL_MOUTH_HALF,
  PITCH,
  TEAMS,
  TUNE,
} from './config.js';
import { PHASE } from './match.js';
import { clamp } from './physics.js';

// One crowd member: a seat in the stands, a shirt colour, a jump phase.
function makeCrowd(random) {
  const crowd = [];
  const shirts = ['#f5d76e', '#e74c3c', '#3498db', '#ecf0f1', '#9b59b6', '#1abc9c', '#e67e22'];
  const addRow = (x0, y0, x1, y1, count) => {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      crowd.push({
        x: x0 + (x1 - x0) * t,
        y: y0 + (y1 - y0) * t,
        shirt: shirts[Math.floor(random() * shirts.length)],
        phase: random() * Math.PI * 2,
        excited: 0,
      });
    }
  };
  addRow(PITCH.left - 10, 96, PITCH.right + 10, 96, 46); // north stand.
  addRow(PITCH.left - 10, 714, PITCH.right + 10, 714, 46); // south stand.
  addRow(56, PITCH.top + 10, 56, PITCH.bottom - 10, 18); // west stand.
  addRow(1224, PITCH.top + 10, 1224, PITCH.bottom - 10, 18); // east stand.
  return crowd;
}

function makeConfetti(random) {
  const pieces = [];
  const colors = ['#f5d76e', '#e8491d', '#1d7fe8', '#ecf0f1', '#2ecc71'];
  for (let i = 0; i < 160; i++) {
    pieces.push({
      x: CENTER_X + (random() - 0.5) * 700,
      y: CENTER_Y - 160 + (random() - 0.5) * 120,
      vx: (random() - 0.5) * 160,
      vy: 60 + random() * 160,
      size: 4 + random() * 6,
      color: colors[i % colors.length],
      rot: random() * Math.PI,
      vr: (random() - 0.5) * 8,
    });
  }
  return pieces;
}

export class Renderer {
  constructor(canvas, random) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.crowd = makeCrowd(random);
    this.confetti = makeConfetti(random);
    this.time = 0;
  }

  // One full frame. `game` is the object main.js owns: match, players, ball,
  // controlled player, input hints and the celebration state.
  draw(game, dt) {
    this.time += dt;
    const ctx = this.ctx;
    this.drawBackdrop(ctx);
    this.drawStands(ctx, game);
    this.drawPitch(ctx);
    this.drawGoals(ctx);
    this.drawPlayers(ctx, game);
    this.drawBall(ctx, game);
    if (game.match.phase === PHASE.GOAL) this.drawConfetti(ctx, dt);
    this.drawScoreboard(ctx, game);
    this.drawHud(ctx, game);
    if (game.match.phase === PHASE.GOAL) this.drawGoalBanner(ctx, game);
    if (game.match.phase === PHASE.TITLE) this.drawTitle(ctx, game);
    if (game.match.phase === PHASE.FULL_TIME) this.drawFullTime(ctx, game);
    if (game.match.phase === PHASE.DEAD_BALL && game.match.deadBall) {
      this.drawDeadBallLabel(ctx, game);
    }
    if (game.paused && game.match.phase !== PHASE.TITLE) this.drawPaused(ctx);
  }

  drawBackdrop(ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    grad.addColorStop(0, '#0e1a12');
    grad.addColorStop(1, '#12241a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    // The volcano on the horizon, behind the north stand, off to the left
    // so it never sits behind the title text.
    ctx.fillStyle = '#1c2f26';
    ctx.beginPath();
    ctx.moveTo(60, 96);
    ctx.lineTo(150, 26);
    ctx.lineTo(185, 26);
    ctx.lineTo(215, 48);
    ctx.lineTo(270, 96);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8491d';
    ctx.beginPath();
    ctx.moveTo(150, 26);
    ctx.lineTo(185, 26);
    ctx.lineTo(179, 40);
    ctx.lineTo(162, 36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f5d76e';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VOLCANO CUP  •  EMBER STRIKERS vs TIDE ROVERS', CENTER_X, 40);
  }

  drawStands(ctx, game) {
    const cheering = game.match.phase === PHASE.GOAL || game.match.goalFlash > 0;
    for (const fan of this.crowd) {
      const jump = cheering ? Math.abs(Math.sin(this.time * 9 + fan.phase)) * 10 : Math.sin(this.time * 1.4 + fan.phase) * 1.5;
      ctx.fillStyle = fan.shirt;
      ctx.beginPath();
      ctx.arc(fan.x, fan.y - jump, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d8c9a3';
      ctx.beginPath();
      ctx.arc(fan.x, fan.y - jump - 6, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Advertising boards between the stands and the pitch.
    ctx.fillStyle = '#f2efe6';
    ctx.fillRect(PITCH.left - 14, PITCH.top - 26, PITCH.right - PITCH.left + 28, 16);
    ctx.fillRect(PITCH.left - 14, PITCH.bottom + 10, PITCH.right - PITCH.left + 28, 16);
    ctx.fillStyle = '#c0392b';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VOLCANO CUP — PLAYED UNDER THE VOLCANO', CENTER_X, PITCH.top - 14);
    ctx.fillStyle = '#1d7fe8';
    ctx.fillText('EMBER STRIKERS  •  TIDE ROVERS  •  MAKE.FUN', CENTER_X, PITCH.bottom + 22);
  }

  drawPitch(ctx) {
    // Mowing stripes.
    const stripes = 12;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2b8f3e';
      const x = PITCH.left + (i * (PITCH.right - PITCH.left)) / stripes;
      ctx.fillRect(x, PITCH.top, (PITCH.right - PITCH.left) / stripes + 1, PITCH.bottom - PITCH.top);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(CENTER_X, PITCH.top);
    ctx.lineTo(CENTER_X, PITCH.bottom);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, six-yard boxes and penalty spots, both ends.
    for (const side of [-1, 1]) {
      const gx = side === -1 ? PITCH.left : PITCH.right;
      const dir = -side;
      ctx.strokeRect(Math.min(gx, gx + dir * 150), CENTER_Y - 130, 150, 260);
      ctx.strokeRect(Math.min(gx, gx + dir * 62), CENTER_Y - 78, 62, 156);
      ctx.beginPath();
      ctx.arc(gx + dir * 108, CENTER_Y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(gx, CENTER_Y - GOAL_MOUTH_HALF, 10, side === -1 ? -Math.PI / 2 : Math.PI / 2, side === -1 ? 0 : Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(gx, CENTER_Y + GOAL_MOUTH_HALF, 10, side === -1 ? 0 : Math.PI, side === -1 ? Math.PI / 2 : Math.PI * 1.5);
      ctx.stroke();
    }
  }

  drawGoals(ctx) {
    for (const side of [-1, 1]) {
      const gx = side === -1 ? PITCH.left : PITCH.right;
      const x0 = side === -1 ? gx - GOAL_DEPTH : gx;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x0, CENTER_Y - GOAL_MOUTH_HALF, GOAL_DEPTH, GOAL_MOUTH_HALF * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(x0, CENTER_Y - GOAL_MOUTH_HALF, GOAL_DEPTH, GOAL_MOUTH_HALF * 2);
      // Net mesh.
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 6; i++) {
        const y = CENTER_Y - GOAL_MOUTH_HALF + (i * GOAL_MOUTH_HALF * 2) / 6;
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + GOAL_DEPTH, y);
        ctx.stroke();
      }
      for (let i = 1; i < 3; i++) {
        const x = x0 + (i * GOAL_DEPTH) / 3;
        ctx.beginPath();
        ctx.moveTo(x, CENTER_Y - GOAL_MOUTH_HALF);
        ctx.lineTo(x, CENTER_Y + GOAL_MOUTH_HALF);
        ctx.stroke();
      }
    }
  }

  drawPlayers(ctx, game) {
    const { players, controlled, ball } = game;
    // A soft shadow under every player, then the player, then the ring that
    // marks the one you control.
    for (const p of players) {
      const team = TEAMS[p.team];
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(p.x + 3, p.y + 12, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of players) {
      const team = TEAMS[p.team];
      const stumble = p.stumbleTimer > 0;
      const bob = stumble ? 0 : Math.sin(this.time * 10 + p.number * 2) * 1.5;
      if (p === controlled && game.match.phase === PHASE.PLAY) {
        ctx.strokeStyle = '#f5d76e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y + bob, TUNE.playerRadius + 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Body: shirt circle, shorts, head, and the number on the chest.
      ctx.fillStyle = team.shirt;
      ctx.beginPath();
      ctx.arc(p.x, p.y + bob, TUNE.playerRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = team.shirtDark;
      ctx.beginPath();
      ctx.arc(p.x, p.y + bob + 8, 8, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = '#f2c89b';
      ctx.beginPath();
      ctx.arc(p.x, p.y + bob - 8, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(p.number), p.x, p.y + bob + 7);
      // Facing tick, so a dribble reads at a glance.
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + bob);
      ctx.lineTo(p.x + p.facingX * (TUNE.playerRadius + 5), p.y + bob + p.facingY * (TUNE.playerRadius + 5));
      ctx.stroke();
      if (p.isKeeper) {
        ctx.fillStyle = '#f5d76e';
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.fillText('GK', p.x, p.y + bob - TUNE.playerRadius - 8);
      }
      if (p === controlled && game.match.phase === PHASE.PLAY) {
        ctx.fillStyle = '#f5d76e';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.fillText('YOU', p.x, p.y + bob - TUNE.playerRadius - 8);
      }
    }
    void ball;
  }

  drawBall(ctx, game) {
    const { ball } = game;
    // The shadow stays on the grass while the ball rises.
    const lift = ball.z * 0.35;
    const scale = 1 + ball.z / 260;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(ball.x + 2, ball.y + 8, 9, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const y = ball.y - lift;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x, y, TUNE.ballRadius * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Pentagon patches, rotating with the spin, so the ball reads at speed.
    ctx.fillStyle = '#222222';
    for (let i = 0; i < 5; i++) {
      const a = ball.spin + (i * Math.PI * 2) / 5;
      const px = ball.x + Math.cos(a) * 5.5 * scale;
      const py = y + Math.sin(a) * 5.5 * scale;
      ctx.beginPath();
      ctx.arc(px, py, 2.2 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawConfetti(ctx, dt) {
    for (const piece of this.confetti) {
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.rot += piece.vr * dt;
      if (piece.y > CANVAS_HEIGHT - 20) {
        piece.y = 120;
        piece.x = CENTER_X + (Math.random() - 0.5) * 700;
      }
      ctx.save();
      ctx.translate(piece.x, piece.y);
      ctx.rotate(piece.rot);
      ctx.fillStyle = piece.color;
      ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      ctx.restore();
    }
  }

  drawScoreboard(ctx, game) {
    const m = game.match;
    const w = 560;
    const x = CENTER_X - w / 2;
    const y = 56;
    ctx.fillStyle = 'rgba(10,14,12,0.88)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, 52, 10);
    ctx.fill();
    ctx.strokeStyle = '#f5d76e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Team names on the flanks, the score in the middle, the clock under it.
    ctx.fillStyle = TEAMS.home.shirt;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('EMBER', x + 92, y + 26);
    ctx.fillStyle = TEAMS.away.shirt;
    ctx.fillText('TIDE', x + w - 92, y + 26);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText(`${m.score.home}  –  ${m.score.away}`, CENTER_X, y + 18);
    ctx.fillStyle = '#f5d76e';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(m.clockText(), CENTER_X, y + 40);
    ctx.textBaseline = 'alphabetic';
  }

  drawHud(ctx, game) {
    const m = game.match;
    if (m.phase === PHASE.TITLE || m.phase === PHASE.FULL_TIME) return;
    const c = game.controlled;
    // Stamina bar for the player you control.
    if (c && !game.autopilot) {
      const w = 180;
      const x = 24;
      const y = CANVAS_HEIGHT - 66;
      ctx.fillStyle = 'rgba(10,14,12,0.8)';
      ctx.beginPath();
      ctx.roundRect(x - 8, y - 8, w + 16, 44, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`STAMINA  #${c.number} ${TEAMS[c.team].name}`, x, y + 4);
      ctx.fillStyle = '#333333';
      ctx.fillRect(x, y + 10, w, 10);
      ctx.fillStyle = c.stamina > 30 ? '#2ecc71' : '#e74c3c';
      ctx.fillRect(x, y + 10, (w * c.stamina) / 100, 10);
    }
    // Controls hint, bottom centre.
    ctx.fillStyle = 'rgba(10,14,12,0.75)';
    ctx.beginPath();
    ctx.roundRect(CENTER_X - 330, CANVAS_HEIGHT - 40, 660, 26, 8);
    ctx.fill();
    ctx.fillStyle = '#e8e8e8';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WASD / Arrows move  •  Space shoot  •  Z pass  •  Shift sprint  •  Q switch player  •  Click to aim a shot  •  P pause  •  M mute', CENTER_X, CANVAS_HEIGHT - 22);
    // Latest event line, above the hint.
    const last = m.events[m.events.length - 1];
    if (last) {
      ctx.fillStyle = '#f5d76e';
      ctx.font = 'italic 14px system-ui, sans-serif';
      ctx.fillText(last.text, CENTER_X, CANVAS_HEIGHT - 52);
    }
  }

  drawGoalBanner(ctx, game) {
    const m = game.match;
    ctx.fillStyle = 'rgba(10,14,12,0.55)';
    ctx.fillRect(0, CENTER_Y - 120, CANVAS_WIDTH, 190);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5d76e';
    ctx.font = 'bold 72px system-ui, sans-serif';
    ctx.fillText('GOAL!', CENTER_X, CENTER_Y - 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(m.goalBanner.replace('GOAL! ', ''), CENTER_X, CENTER_Y + 8);
    ctx.fillStyle = '#e8e8e8';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('The crowd is on its feet — the volcano erupts!', CENTER_X, CENTER_Y + 46);
  }

  drawDeadBallLabel(ctx, game) {
    const db = game.match.deadBall;
    const label = `${db.kind} — ${TEAMS[db.team].name}`;
    ctx.font = 'bold 24px system-ui, sans-serif';
    const w = ctx.measureText(label).width + 36;
    ctx.fillStyle = 'rgba(10,14,12,0.8)';
    ctx.beginPath();
    ctx.roundRect(CENTER_X - w / 2, PITCH.top + 12, w, 36, 8);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5d76e';
    ctx.fillText(label, CENTER_X, PITCH.top + 37);
  }

  drawPaused(ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', CENTER_X, CENTER_Y);
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('Press P to resume', CENTER_X, CENTER_Y + 36);
  }

  drawTitle(ctx, game) {
    ctx.fillStyle = 'rgba(8,12,10,0.72)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5d76e';
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.fillText('VOLCANO CUP', CENTER_X, 250);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('Ember Strikers  vs  Tide Rovers', CENTER_X, 306);
    ctx.fillStyle = '#e8e8e8';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('A two-minute cup final under the volcano. Outscore Tide Rovers before the clock runs out.', CENTER_X, 348);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(game.autopilot ? 'DEMO — both teams play themselves. Press Enter to take control.' : 'Press Enter or click to kick off', CENTER_X, 420);
    ctx.fillStyle = '#f5d76e';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('WASD / Arrows — move     Space — shoot     Z — pass     Shift — sprint     Q — switch player', CENTER_X, 470);
    ctx.fillText('Click anywhere on the pitch to aim a shot there.  P — pause     M — mute', CENTER_X, 498);
    ctx.fillStyle = '#bbbbbb';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('An original game: no licensed teams, kits, music or names. Built for make.fun.', CENTER_X, 560);
  }

  drawFullTime(ctx, game) {
    const m = game.match;
    ctx.fillStyle = 'rgba(8,12,10,0.78)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5d76e';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('FULL TIME', CENTER_X, 240);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(`${TEAMS.home.name} ${m.score.home} – ${m.score.away} ${TEAMS.away.name}`, CENTER_X, 316);
    ctx.fillStyle = '#f5d76e';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(m.resultText(), CENTER_X, 366);
    ctx.fillStyle = '#e8e8e8';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(`Shots  ${m.shots.home} – ${m.shots.away}      ${m.possessionText()}`, CENTER_X, 420);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('Press Enter or R for a rematch', CENTER_X, 480);
  }
}
