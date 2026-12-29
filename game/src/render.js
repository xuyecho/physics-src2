// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. Materials get a face: wood grain, crate cross-planks, rubber shine, wheel hubs.
import { FIELD, FONT, GOAL, GRAVITY_LABEL, PALETTE, TOOL_BUTTONS, toolbarLayout } from './config.js';
import { bodyPoint } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

const TOOLBAR_Y = 0;

function starPath(ctx, x, y, r, points = 5) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? r : r * 0.45;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align = 'left', weight = '') {
    const key = `${weight}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`.trim());
    ctx.font = fonts.get(key);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function drawBackground() {
    const grad = ctx.createLinearGradient(0, FIELD.toolbarH, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(1, PALETTE.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, FIELD.toolbarH, FIELD.width, FIELD.height - FIELD.toolbarH);
    // Faint blueprint dots so empty space still reads as a yard, not a void.
    ctx.fillStyle = 'rgba(238,241,245,0.06)';
    for (let x = 40; x < FIELD.width; x += 80) {
      for (let y = FIELD.toolbarH + 40; y < FIELD.groundY; y += 80) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
    // The ground: dirt with a grass lip.
    ctx.fillStyle = PALETTE.ground;
    ctx.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    ctx.fillStyle = PALETTE.groundTop;
    ctx.fillRect(0, FIELD.groundY, FIELD.width, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 24; x < FIELD.width; x += 64) {
      ctx.fillRect(x, FIELD.groundY + 14, 26, 4);
    }
  }

  function drawGoal(state) {
    ctx.save();
    ctx.strokeStyle = PALETTE.goal;
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.globalAlpha = state.goalFlash > 0 ? 1 : 0.55;
    ctx.strokeRect(GOAL.x, GOAL.y, GOAL.w, GOAL.h);
    ctx.setLineDash([]);
    ctx.fillStyle = PALETTE.goal;
    ctx.fillRect(GOAL.x - 4, GOAL.y - 6, 8, GOAL.h + 6);
    ctx.fillRect(GOAL.x + GOAL.w - 4, GOAL.y - 6, 8, GOAL.h + 6);
    text('BASKET', GOAL.x + GOAL.w / 2, GOAL.y - 12, 13, PALETTE.goal, 'center', 'bold');
    ctx.restore();
  }

  function drawStar(state) {
    const star = state.star;
    if (!star.alive) return;
    const pulse = 1 + 0.12 * Math.sin(state.elapsed * 4);
    const r = star.r * pulse;
    ctx.save();
    ctx.shadowColor = PALETTE.star;
    ctx.shadowBlur = 18;
    ctx.fillStyle = PALETTE.star;
    starPath(ctx, star.x, star.y, r);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#8a6d00';
    text('★', star.x, star.y + 6, 20, '#8a6d00', 'center', 'bold');
    text('STAR +100', star.x, star.y - r - 10, 12, PALETTE.star, 'center', 'bold');
  }

  function drawBody(body) {
    ctx.save();
    ctx.translate(body.x, body.y);
    ctx.rotate(body.angle);
    if (body.kind === 'circle') {
      const grad = ctx.createRadialGradient(-body.r * 0.35, -body.r * 0.35, body.r * 0.2, 0, 0, body.r);
      grad.addColorStop(0, body.light);
      grad.addColorStop(0.7, body.color);
      grad.addColorStop(1, body.dark);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, body.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = body.dark;
      ctx.lineWidth = 2;
      ctx.stroke();
      if (body.material === 'wheel') {
        ctx.fillStyle = body.dark;
        ctx.beginPath();
        ctx.arc(0, 0, body.r * 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = body.light;
        ctx.lineWidth = 3;
        for (let i = 0; i < 4; i += 1) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * body.r * 0.35, Math.sin(a) * body.r * 0.35);
          ctx.lineTo(Math.cos(a) * body.r * 0.85, Math.sin(a) * body.r * 0.85);
          ctx.stroke();
        }
      } else {
        // A shine dot and a spin marker, so a rolling ball reads as rolling.
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(-body.r * 0.35, -body.r * 0.4, body.r * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = body.dark;
        ctx.beginPath();
        ctx.arc(body.r * 0.6, 0, body.r * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const verts = body.verts;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const v of verts) {
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
      }
      const w = maxX - minX;
      const h = maxY - minY;
      ctx.beginPath();
      ctx.moveTo(verts[0].x, verts[0].y);
      for (let i = 1; i < verts.length; i += 1) ctx.lineTo(verts[i].x, verts[i].y);
      ctx.closePath();
      ctx.fillStyle = body.color;
      ctx.fill();
      ctx.strokeStyle = body.dark;
      ctx.lineWidth = 2;
      ctx.stroke();
      if (body.material === 'crate') {
        ctx.strokeStyle = body.dark;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(minX + 4, minY + 4);
        ctx.lineTo(maxX - 4, maxY - 4);
        ctx.moveTo(maxX - 4, minY + 4);
        ctx.lineTo(minX + 4, maxY - 4);
        ctx.stroke();
        ctx.strokeStyle = body.light;
        ctx.lineWidth = 3;
        ctx.strokeRect(minX + 5, minY + 5, w - 10, h - 10);
      } else if (body.material === 'wood') {
        ctx.strokeStyle = body.dark;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(minX + 6, 0);
        ctx.lineTo(maxX - 6, 0);
        ctx.stroke();
        ctx.fillStyle = body.dark;
        ctx.beginPath();
        ctx.arc(minX + 10, 0, 2.5, 0, Math.PI * 2);
        ctx.arc(maxX - 10, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (body.material === 'leaf') {
        ctx.strokeStyle = body.light;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, minY + 6);
        ctx.lineTo(0, maxY - 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawConstraints(state) {
    for (const con of state.constraints) {
      if (con.kind === 'spring') {
        const a = bodyPoint(con.a, con.ax, con.ay);
        const b = bodyPoint(con.b, con.bx, con.by);
        ctx.strokeStyle = PALETTE.spring;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        const segments = 10;
        for (let i = 0; i <= segments; i += 1) {
          const t = i / segments;
          const x = a.x + (b.x - a.x) * t;
          const y = a.y + (b.y - a.y) * t + (i % 2 === 0 ? 0 : 6) * (i === 0 || i === segments ? 0 : 1);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (con.kind === 'rope') {
        const a = bodyPoint(con.a, con.ax, con.ay);
        const b = bodyPoint(con.b, con.bx, con.by);
        ctx.strokeStyle = PALETTE.rope;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        const sag = Math.max(0, con.maxLength - Math.hypot(b.x - a.x, b.y - a.y)) * 0.4;
        ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y);
        ctx.stroke();
      } else if (con.kind === 'pin') {
        const p = bodyPoint(con.body, con.lx, con.ly);
        ctx.strokeStyle = PALETTE.text;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x - 7, p.y - 7);
        ctx.lineTo(p.x + 7, p.y + 7);
        ctx.moveTo(p.x + 7, p.y - 7);
        ctx.lineTo(p.x - 7, p.y + 7);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      ctx.globalAlpha = 1 - p.age / p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawToolbar(state, ui, tool) {
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, 0, FIELD.width, FIELD.toolbarH);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(0, FIELD.toolbarH - 2, FIELD.width, 2);
    text('GRAVITY YARD', 14, 32, 20, PALETTE.text, 'left', 'bold');
    for (const b of toolbarLayout()) {
      const active = (b.kind === 'tool' && b.id === tool)
        || (b.kind === 'action' && b.id === 'pause' && state.paused)
        || (b.kind === 'action' && b.id === 'slow' && state.slowmo);
      ctx.fillStyle = active ? PALETTE.accent : '#2c3549';
      ctx.strokeStyle = active ? PALETTE.accent : PALETTE.panelEdge;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 5);
      ctx.fill();
      ctx.stroke();
      let label = b.label;
      if (b.id === 'gravity') label = `GRAVITY: ${GRAVITY_LABEL[state.gravityName].toUpperCase()}`;
      if (b.id === 'pause') label = state.paused ? 'RESUME' : 'PAUSE';
      text(label, b.x + b.w / 2, b.y + b.h / 2 + 4, b.kind === 'tool' ? 11 : 11, active ? '#1a1a1a' : PALETTE.text, 'center', 'bold');
    }
    // Score block, top right.
    text(`SCORE ${state.score}`, 1266, 24, 17, PALETTE.accent, 'right', 'bold');
    const stats = `★ ${state.stars}   GOALS ${state.goals}   TOWERS ${state.towers}   BODIES ${state.bodies.filter((b) => !b.static).length}`;
    text(stats, 1266, 46, 12, PALETTE.muted, 'right');
    // A hint line under the toolbar, left.
    const hint = TOOL_BUTTONS.find((t) => t.id === tool);
    const hintText = tool === 'spring' || tool === 'rope'
      ? `Drag from one body to another to link them (${tool}).`
      : tool === 'grab'
        ? 'Drag bodies around. Right-click erases anything.'
        : tool === 'pin'
          ? 'Click a body to nail it in place.'
          : tool === 'bomb'
            ? 'Click anywhere to detonate.'
            : tool === 'erase'
              ? 'Click or drag over bodies to remove them.'
              : `Click to drop a ${hint ? hint.label.toLowerCase() : tool}. Keys 1-0 switch tools.`;
    text(hintText, 14, FIELD.toolbarH + 18, 12, PALETTE.muted);
    // Transient message (star, goal, tower, warnings) in the middle of the field.
    if (state.messageTimer > 0 && state.message) {
      text(state.message, FIELD.width / 2, 120, 26, PALETTE.accent, 'center', 'bold');
    }
    if (state.towerBest >= 3) {
      text(`TOWER HEIGHT ${state.towerBest} CRATES`, FIELD.width / 2, FIELD.toolbarH + 40, 13, PALETTE.text, 'center', 'bold');
    }
  }

  function drawDragLine(input) {
    const line = input.dragLine?.();
    if (!line) return;
    ctx.strokeStyle = line.kind === 'spring' ? PALETTE.spring : PALETTE.rope;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(line.x1, line.y1);
    ctx.lineTo(line.x2, line.y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawTitleOverlay() {
    ctx.fillStyle = 'rgba(10,14,22,0.72)';
    ctx.fillRect(0, FIELD.toolbarH, FIELD.width, FIELD.height - FIELD.toolbarH);
    const w = 640;
    const h = 300;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2 + 20;
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.stroke();
    text('GRAVITY YARD', FIELD.width / 2, y + 62, 44, PALETTE.text, 'center', 'bold');
    text('A physics sandbox. Build it. Break it. Build it better.', FIELD.width / 2, y + 100, 17, PALETTE.muted, 'center');
    text('Pick a tool above, click to drop parts, drag to link springs and ropes.', FIELD.width / 2, y + 140, 15, PALETTE.text, 'center');
    text('Knock the ★ star (+100), sink a ball in the basket (+50),', FIELD.width / 2, y + 170, 15, PALETTE.text, 'center');
    text('or stack 5 crates high (+25). Scenes: T tower, D domino, S swing.', FIELD.width / 2, y + 198, 15, PALETTE.text, 'center');
    text('Click anywhere to start — Space pauses', FIELD.width / 2, y + 252, 16, PALETTE.accent, 'center', 'bold');
  }

  function drawPausedOverlay() {
    ctx.fillStyle = 'rgba(10,14,22,0.55)';
    ctx.fillRect(0, FIELD.toolbarH, FIELD.width, FIELD.height - FIELD.toolbarH);
    text('PAUSED', FIELD.width / 2, FIELD.height / 2, 52, PALETTE.text, 'center', 'bold');
    text('Space or P to resume', FIELD.width / 2, FIELD.height / 2 + 40, 18, PALETTE.muted, 'center');
  }

  /** Paint one frame: field, bodies, toolbar, overlays. `ui` carries the title-screen flag. */
  function draw(state, screen, ui, tool, input) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
    const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x + shakeX * view.scale, view.y + shakeY * view.scale);
    drawBackground(state);
    drawGoal(state);
    drawStar(state);
    drawConstraints(state);
    for (const body of state.bodies) {
      if (body.static && body.y > FIELD.groundY) continue; // The ground is drawn by the background.
      if (body.static) drawBody(body);
    }
    for (const body of state.bodies) if (!body.static) drawBody(body);
    drawParticles(state);
    drawDragLine(input);
    drawToolbar(state, ui, tool);
    if (screen === SCREEN_TITLE) drawTitleOverlay();
    else if (screen === SCREEN_PAUSED) drawPausedOverlay();
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, view };
}
