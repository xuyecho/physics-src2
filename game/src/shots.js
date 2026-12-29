// The screenshot scenes behind ?shot=cover|tower|domino|swing. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, so the frame is what a
// short game really looks like and the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { SCREEN_PLAY } from './render.js';

/**
 * Set `world` to the named scene and return the screen to draw over it and the best
 * score to show. Unknown names stage the cover.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name === 'tower') {
    world.applyPreset('tower');
    // Drop a heavy ball onto the tower from above and let the wrecking ball swing in.
    const wreck = world.spawnBody('ball', 830, 200);
    if (wreck) wreck.vx = -260;
    for (let i = 0; i < 1.5 / STEP; i += 1) world.step(STEP, null);
    return { screen: SCREEN_PLAY, best: state.score };
  }
  if (name === 'domino') {
    world.applyPreset('domino');
    // Shove the first ball into the domino row, then let the chain fall.
    const ball = state.bodies[state.bodies.length - 1];
    if (ball) ball.vx = 520;
    for (let i = 0; i < 3.0 / STEP; i += 1) world.step(STEP, null);
    return { screen: SCREEN_PLAY, best: state.score };
  }
  if (name === 'swing') {
    world.applyPreset('swing');
    world.applyPreset('bridge');
    for (let i = 0; i < 3.4 / STEP; i += 1) world.step(STEP, null);
    return { screen: SCREEN_PLAY, best: state.score };
  }
  // Cover: the full yard — tower, dominoes and a swing at once, mid-chaos.
  world.applyPreset('tower');
  world.applyPreset('domino');
  world.applyPreset('swing');
  const ball = world.spawnBody('ball', 400, 140);
  if (ball) ball.vx = 180;
  const wheel = world.spawnBody('wheel', 1050, 160);
  if (wheel) wheel.vx = -140;
  for (let i = 0; i < 2.4 / STEP; i += 1) world.step(STEP, null);
  return { screen: SCREEN_PLAY, best: state.score };
}
