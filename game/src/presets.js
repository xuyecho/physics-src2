// The five ready-made scenes: each one builds a structure out of the same bodies, springs
// and ropes the player can spawn, so a preset is a starting point the player can extend,
// break and rebuild — never a scripted animation.
import { FIELD } from './config.js';
import { createBox, createCircle, createRope, createTriangle } from './physics.js';

function crate(state, x, y, size = 46) {
  const body = createBox(x, y, size, size, {
    mass: 1, restitution: 0.15, friction: 0.6,
    color: '#d9a05b', dark: '#9a6a33', light: '#eec27f', material: 'crate',
  });
  state.bodies.push(body);
  return body;
}

function ball(state, x, y, r = 24, color = '#e5534b') {
  const body = createCircle(x, y, r, {
    mass: 1, restitution: 0.55, friction: 0.4,
    color, dark: '#a83a33', light: '#ff8a7a', material: 'rubber',
  });
  state.bodies.push(body);
  return body;
}

function plank(state, x, y, w = 120, h = 18, angle = 0) {
  const body = createBox(x, y, w, h, {
    mass: 1.4, restitution: 0.15, friction: 0.6, angle,
    color: '#c98f4e', dark: '#9a6a33', light: '#e0aa68', material: 'wood',
  });
  state.bodies.push(body);
  return body;
}

/** A fixed world point a rope can hang from. It is not a body, only a constraint anchor. */
function anchor(x, y) {
  return { kind: 'anchor', x, y, angle: 0, vx: 0, vy: 0, av: 0, invMass: 0, invInertia: 0 };
}

/** A tower of crates with a wrecking ball hanging beside it on a rope. The crates are
 * laid in brickwork (three-wide rows alternating with two-wide gap rows) so no crate
 * bridges a seam under load: a straight stack of seam-bridging crates slowly walks
 * itself apart, brickwork stands until something knocks it down. */
export function buildTower(state, random) {
  const rows = [
    [568, 616, 664],
    [592, 640],
    [568, 616, 664],
    [592, 640],
  ];
  rows.forEach((xs, r) => {
    const y = FIELD.groundY - 23 - r * 46;
    for (const x of xs) crate(state, x, y);
  });
  crate(state, 616, FIELD.groundY - 23 - 4 * 46);
  const wreck = ball(state, 830, 300, 34, '#4f9cf7');
  const top = anchor(830, 130);
  state.constraints.push(createRope(top, 0, 0, wreck, 0, 0, 175));
  void random;
}

/** A row of domino planks and a ball to knock the first one over. */
export function buildDomino(state, random) {
  const startX = 240;
  const gap = 56;
  for (let i = 0; i < 12; i += 1) {
    const x = startX + i * gap;
    const body = createBox(x, FIELD.groundY - 34, 14, 68, {
      mass: 0.9, restitution: 0.1, friction: 0.5, angle: (random() - 0.5) * 0.04,
      color: i % 2 === 0 ? '#e5534b' : '#f2c94c',
      dark: '#a83a33', light: '#ff8a7a', material: 'wood',
    });
    state.bodies.push(body);
  }
  // A little ramp at the end: the last domino lands on a plank and tips a crate off it.
  plank(state, 1010, FIELD.groundY - 90, 150, 16, 0.12);
  crate(state, 1075, FIELD.groundY - 130, 44);
  ball(state, 150, FIELD.groundY - 24, 24, '#58b26a');
}

/** A swing: a plank seat hung by two ropes, with a ball resting on it. */
export function buildSwing(state, random) {
  const seat = plank(state, 640, 420, 190, 18);
  const left = anchor(560, 130);
  const right = anchor(720, 130);
  state.constraints.push(createRope(left, 0, 0, seat, -80, 0, 295));
  state.constraints.push(createRope(right, 0, 0, seat, 80, 0, 295));
  const b = ball(state, 640, 380, 22, '#f2c94c');
  b.vx = 60;
  void random;
}

/**
 * A rope bridge between two crate towers: one rigid beam deck hung by three ropes, with
 * balls to drop on it. A chain of planks folds and sags; a single beam cannot fold, so
 * the deck hangs level and bounces when balls land on it.
 */
export function buildBridge(state, random) {
  const deckY = FIELD.groundY - 4 * 47 - 8;
  for (const bx of [300, 980]) {
    for (let row = 0; row < 4; row += 1) {
      crate(state, bx, FIELD.groundY - 23 - row * 47);
      crate(state, bx + 48, FIELD.groundY - 23 - row * 47);
    }
  }
  const beam = createBox(640, deckY, 620, 16, {
    mass: 4, restitution: 0.15, friction: 0.6,
    color: '#c98f4e', dark: '#9a6a33', light: '#e0aa68', material: 'wood',
  });
  state.bodies.push(beam);
  for (const [ax, lx] of [[360, -280], [640, 0], [920, 280]]) {
    const a = anchor(ax, 130);
    const dist = Math.hypot(640 + lx - ax, deckY - 130);
    state.constraints.push(createRope(a, 0, 0, beam, lx, 0, dist));
  }
  ball(state, 560, 200, 26, '#e5534b');
  ball(state, 760, 160, 26, '#4f9cf7');
  void random;
}

/** A pyramid of crates and triangles with a heavy ball parked on top. */
export function buildPyramid(state, random) {
  const baseY = FIELD.groundY;
  const cx = 640;
  const rows = 5;
  for (let row = 0; row < rows; row += 1) {
    const count = rows - row;
    const y = baseY - 23 - row * 47;
    for (let i = 0; i < count; i += 1) {
      const x = cx + (i - (count - 1) / 2) * 48;
      crate(state, x, y);
    }
  }
  const tri = createTriangle(cx, baseY - 23 - rows * 47 - 8, 56, {
    mass: 1, restitution: 0.2, friction: 0.55,
    color: '#58b26a', dark: '#3a7d49', light: '#8ed19b', material: 'leaf',
  });
  state.bodies.push(tri);
  const wreck = ball(state, 240, 260, 36, '#9b7ede');
  const top = anchor(240, 120);
  state.constraints.push(createRope(top, 0, 0, wreck, 0, 0, 145));
  void random;
}
