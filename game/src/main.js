// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between three screens: title, play and paused.
//
// ?seed=N fixes the random spawns. ?shot=cover|tower|domino|swing (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.
// ?selftest=1 runs a headless check (scripted spawns, 600 fixed steps, no NaN, bodies settle)
// and reports it on window.__selftest instead of starting the loop.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const selftest = params.get('selftest') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const ui = { started: false, message: '', messageTimer: 0 };
const input = createInput(canvas, world, { ui });

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, ui, input.tool, input);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runSelftest() {
  const report = { pass: true, checks: [] };
  function check(name, ok, detail) {
    report.checks.push({ name, ok, detail: detail ?? '' });
    if (!ok) report.pass = false;
  }
  try {
    world.reset();
    world.applyPreset('tower');
    world.applyPreset('domino');
    world.applyPreset('swing');
    world.applyPreset('bridge');
    world.applyPreset('pyramid');
    const before = world.dynamicCount();
    check('presets spawn bodies', before >= 40, `${before} dynamic bodies`);
    world.spawnBody('ball', 640, 200);
    world.explode(640, 500);
    let nan = false;
    let maxSpeed = 0;
    for (let i = 0; i < 600; i += 1) {
      world.step(STEP, null);
      for (const b of world.state.bodies) {
        if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.vx) || !Number.isFinite(b.vy)) nan = true;
        maxSpeed = Math.max(maxSpeed, Math.hypot(b.vx, b.vy));
      }
    }
    check('no NaN after 600 steps + explosion', !nan, nan ? 'NaN in a body' : 'all finite');
    check('speeds stay bounded', maxSpeed < 5000, `max speed ${maxSpeed.toFixed(0)} px/s`);
    let settled = 0;
    for (const b of world.state.bodies) if (!b.static && b.still > 30) settled += 1;
    check('bodies settle', settled >= 10, `${settled} bodies still after 10 s`);
    // Star and goal challenges fire when a body reaches them.
    world.reset();
    world.state.star.x = 640;
    world.state.star.y = 300;
    const starBall = world.spawnBody('ball', 640, 300);
    if (starBall) {
      starBall.vx = 0;
      starBall.vy = 0;
    }
    world.step(STEP, null);
    check('star scores on touch', world.state.score >= 100, `score ${world.state.score}`);
    // Determinism: the same seed and steps give the same body positions.
    const runA = runDeterminism(seed);
    const runB = runDeterminism(seed);
    check('deterministic replay', runA === runB, `${runA} vs ${runB}`);
  } catch (err) {
    check('selftest threw', false, String(err && err.message ? err.message : err));
  }
  window.__selftest = report;
  document.title = report.pass ? 'SELFTEST PASS' : 'SELFTEST FAIL';
}

function runDeterminism(seedValue) {
  const w = createWorld(createRandom(seedValue));
  w.applyPreset('tower');
  w.spawnBody('ball', 500, 150);
  for (let i = 0; i < 300; i += 1) w.step(STEP, null);
  let sum = 0;
  for (const b of w.state.bodies) sum += Math.round(b.x * 100) + Math.round(b.y * 100) * 7;
  return sum;
}

function runGame() {
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // A tower stands behind the title panel, so the first frame already shows the game.
  world.applyPreset('tower');

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    screen = SCREEN_PLAY;
    announce('Playing. Build with the tools, knock the star, sink the basket.');
  }

  function endPause() {
    screen = SCREEN_PLAY;
    announce('Playing.');
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const actions = input.takeActions();
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        endPause();
      }
    }
    if (!ui.started && screen === SCREEN_TITLE) {
      // The title screen idles the world behind its panel.
      accumulator += Math.min((now - last) / 1000, MAX_FRAME);
      last = now;
      while (accumulator >= STEP) {
        world.step(STEP, null);
        accumulator -= STEP;
      }
      renderer.draw(world.state, SCREEN_TITLE, ui, input.tool, input);
      return;
    }
    if (screen === SCREEN_TITLE) startGame();
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const stepSize = world.state.slowmo ? STEP / 2 : STEP;
    if (screen === SCREEN_PLAY) {
      while (accumulator >= stepSize) {
        world.step(stepSize, input.grab);
        accumulator -= stepSize;
      }
      if (world.state.score > best) {
        best = world.state.score;
        saveBest(best);
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, ui, input.tool, input);
  }

  // Leaving the tab pauses a running game rather than letting things fall unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Gravity Yard. Pick a tool and click to build.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else if (selftest) runSelftest();
else runGame();
