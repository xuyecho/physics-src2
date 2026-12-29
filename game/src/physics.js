// The physics engine, written for this game: rigid bodies (circles and convex polygons),
// gravity, SAT collision with impulse + friction, and three constraints (spring, rope, pin).
// No library, no allocation in the hot loop beyond small scratch objects created once here.
// Everything is deterministic for a fixed seed: no Math.random anywhere in this file.

let nextBodyId = 1;

/** Scratch vectors reused by the collision code so a step allocates nothing. */
const scratch = {
  axes: [],
  contacts: [],
};

export function resetBodyIds() {
  nextBodyId = 1;
}

/** Wake a sleeping body so it simulates again. */
export function wakeBody(body) {
  if (!body) return;
  body.asleep = false;
  body.stillFrames = 0;
}

/** A body's inverse mass as the solver sees it: a sleeping body counts as infinitely heavy. */
function effInvMass(body) {
  return body.asleep ? 0 : body.invMass;
}

function polyInertia(mass, verts) {
  // Bounding-box approximation: close enough for boxes and triangles in a sandbox.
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
  return (mass * (w * w + h * h)) / 12;
}

function makeBody(kind, x, y, opts) {
  const mass = opts.static ? 0 : opts.mass || 1;
  const body = {
    id: nextBodyId,
    kind,
    x,
    y,
    angle: opts.angle || 0,
    vx: 0,
    vy: 0,
    av: 0,
    mass,
    invMass: mass === 0 ? 0 : 1 / mass,
    inertia: 0,
    invInertia: 0,
    restitution: opts.restitution ?? 0.25,
    friction: opts.friction ?? 0.5,
    static: !!opts.static,
    color: opts.color || '#c98f4e',
    dark: opts.dark || '#9a6a33',
    light: opts.light || '#e0aa68',
    material: opts.material || 'wood',
    r: 0,
    verts: null,
    // World-space vertices, refreshed by updateWorldVerts before each collision pass.
    world: null,
    // Resting hint: frames spent nearly still, used by the tower challenge.
    still: 0,
    // Sleep: a body that stays slow for half a second freezes (no gravity, no jitter),
    // which is what keeps a finished stack standing instead of shaking itself apart.
    // It wakes on a hard impact, an explosion, a grab, or a stretched spring or rope.
    asleep: false,
    stillFrames: 0,
  };
  nextBodyId += 1;
  if (kind === 'circle') {
    body.r = opts.r || 24;
    body.inertia = 0.5 * mass * body.r * body.r;
  } else {
    body.verts = opts.verts;
    body.world = opts.verts.map(() => ({ x: 0, y: 0 }));
    body.inertia = polyInertia(mass, opts.verts);
  }
  body.invInertia = body.inertia === 0 ? 0 : 1 / body.inertia;
  return body;
}

export function createCircle(x, y, r, opts = {}) {
  return makeBody('circle', x, y, { ...opts, r });
}

export function createBox(x, y, w, h, opts = {}) {
  const hw = w / 2;
  const hh = h / 2;
  return makeBody('poly', x, y, {
    ...opts,
    verts: [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
    ],
  });
}

export function createTriangle(x, y, size, opts = {}) {
  const h = (size * Math.sqrt(3)) / 2;
  return makeBody('poly', x, y, {
    ...opts,
    verts: [
      { x: 0, y: -h / 2 },
      { x: size / 2, y: h / 2 },
      { x: -size / 2, y: h / 2 },
    ],
  });
}

/** A distance spring between two body points. Pulls both ways, with damping. */
export function createSpring(a, ax, ay, b, bx, by, stiffness, damping) {
  const dx = b.x + bx - (a.x + ax);
  const dy = b.y + by - (a.y + ay);
  return {
    kind: 'spring',
    a, ax, ay, b, bx, by,
    rest: Math.hypot(dx, dy),
    stiffness,
    damping,
  };
}

/** A rope: slack until stretched past its length, then it holds. */
export function createRope(a, ax, ay, b, bx, by, maxLength) {
  return { kind: 'rope', a, ax, ay, b, bx, by, maxLength };
}

/** A pin: one body point nailed to a world point. `body` may be null for rope-to-anchor. */
export function createPin(body, lx, ly, x, y) {
  return { kind: 'pin', body, lx, ly, x, y };
}

/** Rotate a local point by the body's angle and add the body's position. */
export function bodyPoint(body, lx, ly) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

/** Velocity of a body point, including the spin around the centre. */
function pointVelocity(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return { x: body.vx - body.av * ry, y: body.vy + body.av * rx };
}

function applyImpulse(body, px, py, jx, jy) {
  if (body.invMass === 0) return;
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.av += body.invInertia * (rx * jy - ry * jx);
}

function updateWorldVerts(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  for (let i = 0; i < body.verts.length; i += 1) {
    const v = body.verts[i];
    body.world[i].x = body.x + v.x * c - v.y * s;
    body.world[i].y = body.y + v.x * s + v.y * c;
  }
}

function projectPoly(verts, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const v of verts) {
    const d = v.x * ax + v.y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function closestPointOnPoly(cx, cy, verts) {
  // Closest point on the polygon's outline to (cx, cy), plus whether the point is inside.
  let best = null;
  let bestD2 = Infinity;
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const len2 = abx * abx + aby * aby;
    let t = len2 === 0 ? 0 : ((cx - a.x) * abx + (cy - a.y) * aby) / len2;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + abx * t;
    const py = a.y + aby * t;
    const d2 = (cx - px) * (cx - px) + (cy - py) * (cy - py);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = { x: px, y: py };
    }
  }
  // Inside test: winding by edge cross products (convex polygon, consistent winding).
  let inside = true;
  let sign = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const cross = (b.x - a.x) * (cy - a.y) - (b.y - a.y) * (cx - a.x);
    if (sign === 0) sign = cross > 0 ? 1 : -1;
    else if ((cross > 0 ? 1 : -1) !== sign && cross !== 0) {
      inside = false;
      break;
    }
  }
  return { point: best, dist2: bestD2, inside };
}

/**
 * Narrow-phase test for one pair. Returns null when apart, else
 * { nx, ny, depth, px, py } — the push-apart normal (from A to B), penetration and contact.
 */
function collide(a, b) {
  if (a.kind === 'circle' && b.kind === 'circle') {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const min = a.r + b.r;
    if (dist >= min || dist === 0) return null;
    const nx = dx / dist;
    const ny = dy / dist;
    const px = a.x + nx * a.r;
    const py = a.y + ny * a.r;
    return { nx, ny, depth: min - dist, points: [{ x: px, y: py }] };
  }
  if (a.kind === 'circle' && b.kind === 'poly') {
    const hit = closestPointOnPoly(a.x, a.y, b.world);
    if (!hit.inside && hit.dist2 >= a.r * a.r) return null;
    let nx;
    let ny;
    let depth;
    if (hit.inside) {
      // Push the circle out along the shortest exit: reuse the closest outline point.
      const dx = a.x - hit.point.x;
      const dy = a.y - hit.point.y;
      const d = Math.hypot(dx, dy) || 1;
      nx = dx / d;
      ny = dy / d;
      depth = a.r + d;
    } else {
      const d = Math.sqrt(hit.dist2) || 1;
      nx = (a.x - hit.point.x) / d;
      ny = (a.y - hit.point.y) / d;
      depth = a.r - d;
    }
    // Normal must point from A (circle) to B (poly): flip it.
    return { nx: -nx, ny: -ny, depth, points: [{ x: hit.point.x, y: hit.point.y }] };
  }
  if (a.kind === 'poly' && b.kind === 'circle') {
    const hit = collide(b, a);
    if (!hit) return null;
    return { nx: -hit.nx, ny: -hit.ny, depth: hit.depth, points: hit.points };
  }
  // Poly vs poly: SAT over both sets of edge normals. The contact points are the vertices
  // of one body that lie inside the other (at most two, the extremes along the tangent),
  // so a crate resting on the ground is pushed at its own footprint, not at the midpoint
  // between the two centres — that midpoint is far outside a small body on a big ground
  // and the lever arm spins it apart.
  let minOverlap = Infinity;
  let minNx = 0;
  let minNy = 0;
  for (let shape = 0; shape < 2; shape += 1) {
    const verts = shape === 0 ? a.world : b.world;
    for (let i = 0; i < verts.length; i += 1) {
      const p = verts[i];
      const q = verts[(i + 1) % verts.length];
      let nx = -(q.y - p.y);
      let ny = q.x - p.x;
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      const pa = projectPoly(a.world, nx, ny);
      const pb = projectPoly(b.world, nx, ny);
      const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
      if (overlap <= 0) return null;
      if (overlap < minOverlap) {
        minOverlap = overlap;
        minNx = nx;
        minNy = ny;
      }
    }
  }
  // Face the normal from A toward B.
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx * minNx + dy * minNy < 0) {
    minNx = -minNx;
    minNy = -minNy;
  }
  const points = contactPoints(a, b, minNx, minNy);
  return { nx: minNx, ny: minNy, depth: minOverlap, points };
}

/** Is (x, y) inside the convex polygon `verts` (world space)? */
function pointInPoly(x, y, verts) {
  let sign = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const p = verts[i];
    const q = verts[(i + 1) % verts.length];
    const cross = (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x);
    if (sign === 0) sign = cross > 0 ? 1 : -1;
    else if (cross !== 0 && (cross > 0 ? 1 : -1) !== sign) return false;
  }
  return true;
}

/**
 * The contact points for two overlapping convex polygons: the vertices of each that lie
 * inside the other, reduced to the two extremes along the tangent. With none (an edge-edge
 * cross with no vertex inside), the midpoint between the centres, clamped into the smaller
 * body's box so the push still lands on a real body.
 */
function contactPoints(a, b, nx, ny) {
  const found = [];
  function add(x, y) {
    for (const p of found) if (Math.abs(p.x - x) < 0.5 && Math.abs(p.y - y) < 0.5) return;
    found.push({ x, y });
  }
  for (const v of a.world) if (pointInPoly(v.x, v.y, b.world)) add(v.x, v.y);
  for (const v of b.world) if (pointInPoly(v.x, v.y, a.world)) add(v.x, v.y);
  if (found.length === 0) {
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    // Clamp into the smaller body's span so the contact stays on a body.
    const small = a.kind === 'circle' || (b.kind === 'poly' && a.world.length <= b.world.length) ? a : b;
    const big = small === a ? b : a;
    void big;
    if (small.kind === 'poly') {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const v of small.world) {
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
      }
      found.push({
        x: Math.max(minX, Math.min(maxX, mx)),
        y: Math.max(minY, Math.min(maxY, my)),
      });
    } else {
      found.push({ x: mx, y: my });
    }
    return found;
  }
  if (found.length <= 2) return found;
  // Keep the two extremes along the tangent (perpendicular to the normal).
  const tx = -ny;
  const ty = nx;
  let lo = found[0];
  let hi = found[0];
  let loD = Infinity;
  let hiD = -Infinity;
  for (const p of found) {
    const d = p.x * tx + p.y * ty;
    if (d < loD) {
      loD = d;
      lo = p;
    }
    if (d > hiD) {
      hiD = d;
      hi = p;
    }
  }
  return lo === hi ? [lo] : [lo, hi];
}

/** Resolve one contact (normal + friction) at every contact point of the pair. */
function resolveContact(a, b, c) {
  for (const p of c.points) resolvePoint(a, b, c, p.x, p.y);
}

function resolvePoint(a, b, c, px, py) {
  const va = pointVelocity(a, px, py);
  const vb = pointVelocity(b, px, py);
  const rvx = vb.x - va.x;
  const rvy = vb.y - va.y;
  const vn = rvx * c.nx + rvy * c.ny;
  if (vn > 0) return; // Separating already.
  const rax = px - a.x;
  const ray = py - a.y;
  const rbx = px - b.x;
  const rby = py - b.y;
  const rnA = rax * c.ny - ray * c.nx;
  const rnB = rbx * c.ny - rby * c.nx;
  const denom = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
  if (denom === 0) return;
  // Restitution only kicks in above a small impact speed, so stacks settle instead of jittering.
  const speed = -vn;
  const e = speed > 60 ? Math.min(a.restitution, b.restitution) : 0;
  // The impulse is shared across the pair's contact points: solving each point at full
  // strength would double-kick a resting stack and shake it apart over seconds.
  const share = 1 / c.points.length;
  const jn = (-(1 + e) * vn) / denom * share;
  applyImpulse(a, px, py, -jn * c.nx, -jn * c.ny);
  applyImpulse(b, px, py, jn * c.nx, jn * c.ny);
  // Friction, clamped to the normal impulse, shared the same way.
  const va2 = pointVelocity(a, px, py);
  const vb2 = pointVelocity(b, px, py);
  const rvx2 = vb2.x - va2.x;
  const rvy2 = vb2.y - va2.y;
  const tx = -c.ny;
  const ty = c.nx;
  const vt = rvx2 * tx + rvy2 * ty;
  const mu = Math.sqrt(a.friction * b.friction);
  let jt = (-vt / denom) * share;
  const maxFriction = Math.abs(jn) * mu;
  jt = Math.max(-maxFriction, Math.min(maxFriction, jt));
  applyImpulse(a, px, py, -jt * tx, -jt * ty);
  applyImpulse(b, px, py, jt * tx, jt * ty);
}

function correctPositions(a, b, c) {
  const totalInv = a.invMass + b.invMass;
  if (totalInv === 0) return;
  const slop = 0.5;
  // Split the push across the contact points so two contacts do not shove twice as hard.
  const percent = 0.8 / c.points.length;
  const push = (Math.max(c.depth - slop, 0) * percent) / totalInv;
  a.x -= c.nx * push * a.invMass;
  a.y -= c.ny * push * a.invMass;
  b.x += c.nx * push * b.invMass;
  b.y += c.ny * push * b.invMass;
}

function applySpringForce(spring, dt) {
  const pa = bodyPoint(spring.a, spring.ax, spring.ay);
  const pb = bodyPoint(spring.b, spring.bx, spring.by);
  let dx = pb.x - pa.x;
  let dy = pb.y - pa.y;
  const len = Math.hypot(dx, dy) || 0.0001;
  // A spring stretched well past its rest length wakes a sleeping end: something is pulling it.
  if (Math.abs(len - spring.rest) > 8) {
    if (spring.a.asleep) wakeBody(spring.a);
    if (spring.b.asleep) wakeBody(spring.b);
  }
  dx /= len;
  dy /= len;
  const va = pointVelocity(spring.a, pa.x, pa.y);
  const vb = pointVelocity(spring.b, pb.x, pb.y);
  const rel = (vb.x - va.x) * dx + (vb.y - va.y) * dy;
  const force = -spring.stiffness * (len - spring.rest) - spring.damping * rel;
  const fx = dx * force;
  const fy = dy * force;
  if (spring.a.invMass !== 0 && !spring.a.asleep) {
    spring.a.vx -= fx * spring.a.invMass * dt;
    spring.a.vy -= fy * spring.a.invMass * dt;
  }
  if (spring.b.invMass !== 0 && !spring.b.asleep) {
    spring.b.vx += fx * spring.b.invMass * dt;
    spring.b.vy += fy * spring.b.invMass * dt;
  }
}

function applyRope(rope) {
  const pa = bodyPoint(rope.a, rope.ax, rope.ay);
  const pb = bodyPoint(rope.b, rope.bx, rope.by);
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return;
  const nx = dx / len;
  const ny = dy / len;
  // A rope pulled past its length wakes a sleeping end: something is dragging it.
  if (len > rope.maxLength + 1) {
    if (rope.a.asleep) wakeBody(rope.a);
    if (rope.b.asleep) wakeBody(rope.b);
  }
  if (len > rope.maxLength) {
    const excess = len - rope.maxLength;
    const totalInv = effInvMass(rope.a) + effInvMass(rope.b);
    if (totalInv !== 0) {
      const push = excess / totalInv;
      rope.a.x += nx * push * effInvMass(rope.a);
      rope.a.y += ny * push * effInvMass(rope.a);
      rope.b.x -= nx * push * effInvMass(rope.b);
      rope.b.y -= ny * push * effInvMass(rope.b);
    }
  }
  // Velocity constraint: when the rope is taut and one end is fixed (an anchor or a static
  // body), the free end may not separate along it. Without this, gravity keeps adding
  // speed the position fix hides, and the stored velocity fires off the moment the rope
  // goes slack. Body-to-body ropes stay positional-only: their ends both move, and the
  // velocity term would fight the chain's own swing.
  const anchored = effInvMass(rope.a) === 0 || effInvMass(rope.b) === 0;
  if (anchored && len >= rope.maxLength - 0.5) {
    const va = pointVelocity(rope.a, pa.x, pa.y);
    const vb = pointVelocity(rope.b, pb.x, pb.y);
    const rv = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
    if (rv <= 0) return;
    const rax = pa.x - rope.a.x;
    const ray = pa.y - rope.a.y;
    const rbx = pb.x - rope.b.x;
    const rby = pb.y - rope.b.y;
    const rnA = rax * ny - ray * nx;
    const rnB = rbx * ny - rby * nx;
    const denom = effInvMass(rope.a) + effInvMass(rope.b) + rope.a.invInertia * rnA * rnA + rope.b.invInertia * rnB * rnB;
    if (denom === 0) return;
    const j = -rv / denom;
    applyImpulse(rope.a, pa.x, pa.y, -j * nx, -j * ny);
    applyImpulse(rope.b, pb.x, pb.y, j * nx, j * ny);
  }
}

function applyPin(pin, dt) {
  // A pin is a very stiff damped spring to a fixed world point; two substeps keep it honest.
  const body = pin.body;
  if (!body || body.invMass === 0) return;
  const p = bodyPoint(body, pin.lx, pin.ly);
  const dx = pin.x - p.x;
  const dy = pin.y - p.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.01) return;
  const k = 9000;
  const c = 60;
  const v = pointVelocity(body, p.x, p.y);
  const fx = dx * k - v.x * c;
  const fy = dy * k - v.y * c;
  body.vx += fx * body.invMass * dt;
  body.vy += fy * body.invMass * dt;
  const rx = p.x - body.x;
  const ry = p.y - body.y;
  body.av += body.invInertia * (rx * fy - ry * fx) * dt;
}

/**
 * Advance the world one fixed step. `bodies` includes the static ground and walls.
 * `constraints` holds springs, ropes and pins; `grab` is an optional mouse spring
 * { body, lx, ly, x, y } or null. Gravity is a plain number (px/s^2).
 */
export function stepPhysics(bodies, constraints, grab, gravity, dt) {
  const sub = dt / 2;
  for (let s = 0; s < 2; s += 1) {
    // Forces: gravity + springs + pins + the mouse grab. Sleeping bodies skip all of it:
    // they are frozen in place until something wakes them.
    for (const body of bodies) {
      if (body.static || body.asleep) continue;
      body.vy += gravity * sub;
      // Mild air drag keeps wild spins from lasting forever.
      body.vx *= 0.9995;
      body.vy *= 0.9995;
      body.av *= 0.998;
    }
    for (const con of constraints) {
      if (con.kind === 'spring') applySpringForce(con, sub);
      else if (con.kind === 'pin') {
        if (!con.body.asleep) applyPin(con, sub);
      }
    }
    if (grab && grab.body && grab.body.invMass !== 0) {
      if (grab.body.asleep) wakeBody(grab.body);
      const p = bodyPoint(grab.body, grab.lx, grab.ly);
      const dx = grab.x - p.x;
      const dy = grab.y - p.y;
      const v = pointVelocity(grab.body, p.x, p.y);
      const k = 2600;
      const c = 90;
      const fx = dx * k - v.x * c;
      const fy = dy * k - v.y * c;
      grab.body.vx += fx * grab.body.invMass * sub;
      grab.body.vy += fy * grab.body.invMass * sub;
      const rx = p.x - grab.body.x;
      const ry = p.y - grab.body.y;
      grab.body.av += grab.body.invInertia * (rx * fy - ry * fx) * sub;
    }

    // Integrate (sleeping bodies stay exactly where they are).
    for (const body of bodies) {
      if (body.static || body.asleep) continue;
      body.x += body.vx * sub;
      body.y += body.vy * sub;
      body.angle += body.av * sub;
    }

    // Collisions: refresh world vertices, find contacts, solve, correct.
    for (const body of bodies) if (body.kind === 'poly') updateWorldVerts(body);
    scratch.contacts.length = 0;
    for (let i = 0; i < bodies.length; i += 1) {
      for (let j = i + 1; j < bodies.length; j += 1) {
        const a = bodies[i];
        const b = bodies[j];
        if (a.invMass === 0 && b.invMass === 0) continue;
        const c = collide(a, b);
        if (c) scratch.contacts.push({ a, b, c });
      }
    }
    // Contacts are solved below in three velocity iterations, then corrected once.
    // A hard impact wakes sleeping bodies first, so the hit moves them for real.
    for (const hit of scratch.contacts) {
      const p = hit.c.points[0];
      const va = pointVelocity(hit.a, p.x, p.y);
      const vb = pointVelocity(hit.b, p.x, p.y);
      const vn = (vb.x - va.x) * hit.c.nx + (vb.y - va.y) * hit.c.ny;
      if (vn < -80) {
        if (hit.a.asleep) wakeBody(hit.a);
        if (hit.b.asleep) wakeBody(hit.b);
      }
    }
    for (let iter = 0; iter < 3; iter += 1) {
      // Alternate the solving direction each iteration: solving the pairs in a fixed
      // order biases a resting stack (the first pair's impulse changes the velocities
      // the second pair sees), which slowly walks a tower apart. Forward, back, forward
      // cancels that drift.
      if (iter % 2 === 0) {
        for (const hit of scratch.contacts) resolveContact(hit.a, hit.b, hit.c);
      } else {
        for (let k = scratch.contacts.length - 1; k >= 0; k -= 1) {
          const hit = scratch.contacts[k];
          resolveContact(hit.a, hit.b, hit.c);
        }
      }
    }
    for (const hit of scratch.contacts) correctPositions(hit.a, hit.b, hit.c);
    // Contact damping: a body resting on something sheds its jitter fast. Slow bodies
    // in contact lose 15% of their linear speed each substep, so a stack's solver noise
    // drains away instead of accumulating into a lean that topples it. Angular velocity
    // is left alone on purpose: a tipping domino needs its spin to build, and damping
    // that would freeze the whole domino run mid-fall. Fast bodies are untouched, and
    // bodies with no contact at all keep their motion.
    for (const hit of scratch.contacts) {
      for (const body of [hit.a, hit.b]) {
        if (body.static || body.asleep) continue;
        const speed = Math.hypot(body.vx, body.vy);
        if (speed < 50) {
          body.vx *= 0.85;
          body.vy *= 0.85;
        }
      }
    }

    // Ropes hold only after the bodies have moved.
    for (const con of constraints) if (con.kind === 'rope') applyRope(con);

    // Sleeping bodies keep none of the velocity the solver lent them this substep:
    // they count as infinitely heavy while asleep, and wake only on a hard hit.
    for (const body of bodies) {
      if (body.asleep) {
        body.vx = 0;
        body.vy = 0;
        body.av = 0;
      }
    }
  }

  // Sleep update, once per fixed step: slow for half a second and the body freezes.
  for (const body of bodies) {
    if (body.static) continue;
    const speed = Math.hypot(body.vx, body.vy) + Math.abs(body.av) * 20;
    body.still = speed < 12 ? body.still + 1 : 0;
    if (body.asleep) continue;
    if (speed < 25 && Math.abs(body.av) < 0.4) {
      body.stillFrames += 1;
      if (body.stillFrames >= 30) {
        body.asleep = true;
        body.vx = 0;
        body.vy = 0;
        body.av = 0;
      }
    } else {
      body.stillFrames = 0;
    }
  }
}

/** The topmost point of a body (for the tower-height measure). */
export function bodyTop(body) {
  if (body.kind === 'circle') return body.y - body.r;
  let top = Infinity;
  for (const v of body.world) if (v.y < top) top = v.y;
  return top;
}
