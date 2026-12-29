// The game's rules and state, with no drawing and no browser in it: the bodies, springs,
// ropes and pins, spawning, the star and basket challenges, the tower counter, particles
// and the score. step() advances one fixed step and returns what happened as bit flags,
// so the caller can react without the world knowing about screens or sound.
import {
  FIELD, GRAVITY, GRAVITY_ORDER, MAX_BODIES, MAX_PARTICLES, SCORE, SPAWN, STAR, GOAL,
} from './config.js';
import {
  bodyTop, createBox, createCircle, createPin, createRope, createSpring, createTriangle,
  resetBodyIds, stepPhysics, wakeBody,
} from './physics.js';
import { buildBridge, buildDomino, buildPyramid, buildSwing, buildTower } from './presets.js';

export const EVENT_STAR = 1;
export const EVENT_GOAL = 2;
export const EVENT_TOWER = 4;
export const EVENT_BOOM = 8;

const PALETTES = [
  { color: '#e5534b', dark: '#a83a33', light: '#ff8a7a', material: 'rubber' },
  { color: '#4f9cf7', dark: '#35608f', light: '#8ec2ff', material: 'rubber' },
  { color: '#58b26a', dark: '#3a7d49', light: '#8ed19b', material: 'rubber' },
  { color: '#f2c94c', dark: '#a8871f', light: '#ffe27a', material: 'rubber' },
  { color: '#9b7ede', dark: '#6a4fa8', light: '#c2a8f5', material: 'rubber' },
];

function pickPalette(random) {
  return PALETTES[Math.floor(random() * PALETTES.length)];
}

export function createWorld(random) {
  resetBodyIds();
  const state = {
    bodies: [],
    constraints: [],
    particles: [],
    score: 0,
    stars: 0,
    goals: 0,
    towers: 0,
    elapsed: 0,
    gravityName: 'earth',
    slowmo: false,
    paused: false,
    star: { x: STAR.x, y: STAR.y, r: STAR.r, alive: true, timer: 0 },
    goalFlash: 0,
    starFlash: 0,
    towerFlash: 0,
    towerBest: 0,
    towerAwarded: false,
    shake: 0,
    message: '',
    messageTimer: 0,
  };

  function addStaticWalls() {
    // Ground, left wall, right wall: static boxes the sandbox plays inside.
    state.bodies.push(createBox(FIELD.width / 2, FIELD.groundY + 18, FIELD.width + 40, 36, { static: true, color: '#3a2f22', friction: 0.8 }));
    state.bodies.push(createBox(-10, FIELD.height / 2, 20, FIELD.height, { static: true, color: '#2a3040', friction: 0.4 }));
    state.bodies.push(createBox(FIELD.width + 10, FIELD.height / 2, 20, FIELD.height, { static: true, color: '#2a3040', friction: 0.4 }));
  }

  function reset() {
    state.bodies.length = 0;
    state.constraints.length = 0;
    state.particles.length = 0;
    state.score = 0;
    state.stars = 0;
    state.goals = 0;
    state.towers = 0;
    state.elapsed = 0;
    state.star = { x: STAR.x, y: STAR.y, r: STAR.r, alive: true, timer: 0 };
    state.goalFlash = 0;
    state.starFlash = 0;
    state.towerFlash = 0;
    state.towerBest = 0;
    state.towerAwarded = false;
    state.shake = 0;
    state.message = '';
    state.messageTimer = 0;
    addStaticWalls();
  }

  function dynamicCount() {
    let n = 0;
    for (const b of state.bodies) if (!b.static) n += 1;
    return n;
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      if (state.particles.length >= MAX_PARTICLES) return;
      const a = random() * Math.PI * 2;
      const v = speed * (0.3 + random() * 0.7);
      state.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - speed * 0.35,
        life: 0.5 + random() * 0.7,
        age: 0,
        color,
        size: 2 + random() * 4,
      });
    }
  }

  function spawnBody(kind, x, y) {
    if (dynamicCount() >= MAX_BODIES) {
      state.message = 'Yard is full — erase something first!';
      state.messageTimer = 2;
      return null;
    }
    const clampedX = Math.max(40, Math.min(FIELD.width - 40, x));
    const clampedY = Math.max(FIELD.toolbarH + 30, Math.min(FIELD.groundY - 30, y));
    const pal = pickPalette(random);
    let body = null;
    if (kind === 'box') {
      const s = SPAWN.box * (0.85 + random() * 0.3);
      body = createBox(clampedX, clampedY, s, s, {
        mass: 1, restitution: 0.15, friction: 0.6,
        color: '#d9a05b', dark: '#9a6a33', light: '#eec27f', material: 'crate',
      });
    } else if (kind === 'ball') {
      body = createCircle(clampedX, clampedY, SPAWN.ball * (0.85 + random() * 0.3), {
        mass: 1, restitution: 0.55, friction: 0.4, ...pal,
      });
    } else if (kind === 'tri') {
      body = createTriangle(clampedX, clampedY, SPAWN.tri, {
        mass: 1, restitution: 0.2, friction: 0.55,
        color: '#58b26a', dark: '#3a7d49', light: '#8ed19b', material: 'leaf',
      });
    } else if (kind === 'plank') {
      body = createBox(clampedX, clampedY, SPAWN.plankW, SPAWN.plankH, {
        mass: 1.4, restitution: 0.15, friction: 0.6,
        color: '#c98f4e', dark: '#9a6a33', light: '#e0aa68', material: 'wood',
      });
    } else if (kind === 'wheel') {
      body = createCircle(clampedX, clampedY, SPAWN.wheel, {
        mass: 1.6, restitution: 0.3, friction: 0.25, ...pal, material: 'wheel',
      });
    }
    if (body) {
      body.angle = (random() - 0.5) * 0.3;
      state.bodies.push(body);
    }
    return body;
  }

  /** The body whose shape holds (x, y), topmost first; null when the point is empty. */
  function bodyAt(x, y) {
    for (let i = state.bodies.length - 1; i >= 0; i -= 1) {
      const b = state.bodies[i];
      if (b.static) continue;
      if (b.kind === 'circle') {
        if (Math.hypot(x - b.x, y - b.y) <= b.r) return b;
      } else {
        // Point-in-convex-polygon via the world vertices.
        let inside = true;
        let sign = 0;
        for (let j = 0; j < b.world.length; j += 1) {
          const a = b.world[j];
          const c = b.world[(j + 1) % b.world.length];
          const cross = (c.x - a.x) * (y - a.y) - (c.y - a.y) * (x - a.x);
          if (sign === 0) sign = cross > 0 ? 1 : -1;
          else if (cross !== 0 && (cross > 0 ? 1 : -1) !== sign) {
            inside = false;
            break;
          }
        }
        if (inside) return b;
      }
    }
    return null;
  }

  function eraseAt(x, y) {
    const body = bodyAt(x, y);
    if (!body) return false;
    state.bodies = state.bodies.filter((b) => b !== body);
    state.constraints = state.constraints.filter((c) => c.a !== body && c.b !== body && c.body !== body);
    burst(body.x, body.y, '#9aa5b8', 10, 160);
    // The support is gone: everything above it wakes up and falls for real.
    for (const b of state.bodies) wakeBody(b);
    return true;
  }

  function explode(x, y) {
    const R = 230;
    const POWER = 900;
    for (const b of state.bodies) {
      if (b.static) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const d = Math.hypot(dx, dy);
      if (d > R * 1.5) continue;
      wakeBody(b);
      if (d > R || d < 1) continue;
      const f = (1 - d / R) * POWER;
      b.vx += (dx / d) * f * b.invMass;
      b.vy += (dy / d) * f * b.invMass - 120 * b.invMass;
      b.av += (random() - 0.5) * 8;
    }
    burst(x, y, '#ff9d5c', 26, 420);
    burst(x, y, '#f2c94c', 16, 300);
    burst(x, y, '#8b93a3', 12, 180);
    state.shake = 10;
    return EVENT_BOOM;
  }

  /** Link two body points with a spring (drag from one body to another). */
  function linkSpring(a, ax, ay, b, bx, by) {
    if (!a || !b || a === b) return null;
    const localA = toLocal(a, ax, ay);
    const localB = toLocal(b, bx, by);
    const spring = createSpring(a, localA.x, localA.y, b, localB.x, localB.y, 420, 18);
    state.constraints.push(spring);
    return spring;
  }

  function linkRope(a, ax, ay, b, bx, by) {
    if (!a || !b || a === b) return null;
    const localA = toLocal(a, ax, ay);
    const localB = toLocal(b, bx, by);
    const len = Math.hypot(bx - ax, by - ay);
    const rope = createRope(a, localA.x, localA.y, b, localB.x, localB.y, Math.max(30, len));
    state.constraints.push(rope);
    return rope;
  }

  /** Pin a body to the world at the clicked point. */
  function pinBody(body, x, y) {
    if (!body) return null;
    const local = toLocal(body, x, y);
    const pin = createPin(body, local.x, local.y, x, y);
    state.constraints.push(pin);
    return pin;
  }

  /** Anchor a rope's free end to a fixed world point (used by the swing preset). */
  function anchorRope(body, lx, ly, x, y, maxLength) {
    const anchor = { kind: 'anchor', x, y, angle: 0, vx: 0, vy: 0, av: 0, invMass: 0, invInertia: 0 };
    const rope = createRope(anchor, 0, 0, body, lx, ly, maxLength);
    state.constraints.push(rope);
    return rope;
  }

  function toLocal(body, x, y) {
    const c = Math.cos(-body.angle);
    const s = Math.sin(-body.angle);
    const dx = x - body.x;
    const dy = y - body.y;
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  function applyPreset(name) {
    if (name === 'tower') buildTower(state, random);
    else if (name === 'domino') buildDomino(state, random);
    else if (name === 'swing') buildSwing(state, random);
    else if (name === 'bridge') buildBridge(state, random);
    else if (name === 'pyramid') buildPyramid(state, random);
    for (const b of state.bodies) wakeBody(b);
    state.message = `${name[0].toUpperCase() + name.slice(1)} scene built — knock it down!`;
    state.messageTimer = 2.5;
  }

  function cycleGravity() {
    const i = GRAVITY_ORDER.indexOf(state.gravityName);
    state.gravityName = GRAVITY_ORDER[(i + 1) % GRAVITY_ORDER.length];
    state.message = `Gravity: ${state.gravityName}`;
    state.messageTimer = 1.5;
    return state.gravityName;
  }

  function clearDynamic() {
    state.bodies = state.bodies.filter((b) => b.static);
    state.constraints.length = 0;
    state.particles.length = 0;
    state.star = { x: STAR.x, y: STAR.y, r: STAR.r, alive: true, timer: 0 };
  }

  function checkChallenges() {
    let events = 0;
    // The star: any dynamic body touching it scores, and the star hops somewhere new.
    if (state.star.alive) {
      for (const b of state.bodies) {
        if (b.static) continue;
        if (Math.hypot(b.x - state.star.x, b.y - state.star.y) < state.star.r + (b.r || 26)) {
          state.star.alive = false;
          state.star.timer = 2;
          state.score += SCORE.star;
          state.stars += 1;
          state.starFlash = 1;
          burst(state.star.x, state.star.y, '#ffd94a', 30, 380);
          state.message = `STAR! +${SCORE.star}`;
          state.messageTimer = 2;
          events |= EVENT_STAR;
          break;
        }
      }
    } else {
      state.star.timer -= 1 / 60;
      if (state.star.timer <= 0) {
        state.star.x = 240 + random() * 800;
        state.star.y = 160 + random() * 260;
        state.star.alive = true;
      }
    }
    // The basket: a ball resting inside the goal zone scores once, then the zone cools down.
    if (state.goalFlash <= 0) {
      for (const b of state.bodies) {
        if (b.static || b.kind !== 'circle') continue;
        if (b.x > GOAL.x && b.x < GOAL.x + GOAL.w && b.y > GOAL.y && b.y < GOAL.y + GOAL.h && Math.hypot(b.vx, b.vy) < 120) {
          state.score += SCORE.goal;
          state.goals += 1;
          state.goalFlash = 2;
          burst(b.x, b.y, '#7dd3fc', 24, 320);
          state.message = `GOAL! +${SCORE.goal}`;
          state.messageTimer = 2;
          events |= EVENT_GOAL;
          break;
        }
      }
    }
    // The tower: five or more still crates stacked high above the ground line.
    let high = 0;
    for (const b of state.bodies) {
      if (b.static || b.material !== 'crate') continue;
      if (bodyTop(b) < FIELD.groundY - 5 * 46 && b.still > 20) high += 1;
    }
    if (high > state.towerBest) state.towerBest = high;
    if (high >= SCORE.towerCrates && !state.towerAwarded) {
      state.towerAwarded = true;
      state.score += SCORE.tower;
      state.towers += 1;
      state.towerFlash = 1;
      state.message = `TOWER x${high}! +${SCORE.tower}`;
      state.messageTimer = 2;
      events |= EVENT_TOWER;
    } else if (high < 3) {
      state.towerAwarded = false;
    }
    return events;
  }

  /** One fixed step: physics, particles, challenges, timers. Returns event flags. */
  function step(dt, grab) {
    state.elapsed += dt;
    if (state.goalFlash > 0) state.goalFlash -= dt;
    if (state.starFlash > 0) state.starFlash -= dt * 0.6;
    if (state.towerFlash > 0) state.towerFlash -= dt * 0.6;
    if (state.messageTimer > 0) state.messageTimer -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 30);
    const gravity = GRAVITY[state.gravityName];
    stepPhysics(state.bodies, state.constraints, grab, gravity, dt);
    // Particles drift and fade.
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        state.particles.splice(i, 1);
        continue;
      }
      p.vy += 500 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    return checkChallenges();
  }

  reset();
  return {
    state, reset, step, spawnBody, bodyAt, eraseAt, explode,
    linkSpring, linkRope, pinBody, anchorRope, applyPreset,
    cycleGravity, clearDynamic, dynamicCount, burst,
  };
}
