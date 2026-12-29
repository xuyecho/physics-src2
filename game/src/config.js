// Every tuning number, colour and toolbar layout in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. The toolbar lives inside the canvas, at the top of the field.

export const FIELD = { width: 1280, height: 720, groundY: 684, toolbarH: 64 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;
/** Physics substeps per fixed step (smaller dt keeps springs and stacks stable). */
export const SUBSTEPS = 2;

export const GRAVITY = {
  moon: 520,
  earth: 1400,
  jupiter: 2600,
};
export const GRAVITY_ORDER = ['moon', 'earth', 'jupiter'];
export const GRAVITY_LABEL = { moon: 'Moon', earth: 'Earth', jupiter: 'Jupiter' };

/** How many dynamic bodies may exist at once; the spawn tools refuse past this. */
export const MAX_BODIES = 140;
/** How many particles (dust, sparks, confetti) may exist at once. */
export const MAX_PARTICLES = 320;

export const TOOL = {
  BOX: 'box',
  BALL: 'ball',
  TRI: 'tri',
  PLANK: 'plank',
  WHEEL: 'wheel',
  SPRING: 'spring',
  ROPE: 'rope',
  PIN: 'pin',
  GRAB: 'grab',
  BOMB: 'bomb',
  ERASE: 'erase',
};

/** Toolbar buttons, left to right: { id, label, key }. x/w are computed by toolbarLayout(). */
export const TOOL_BUTTONS = [
  { id: TOOL.BOX, label: 'BOX', key: '1' },
  { id: TOOL.BALL, label: 'BALL', key: '2' },
  { id: TOOL.TRI, label: 'TRI', key: '3' },
  { id: TOOL.PLANK, label: 'PLANK', key: '4' },
  { id: TOOL.WHEEL, label: 'WHEEL', key: '5' },
  { id: TOOL.SPRING, label: 'SPRING', key: '6' },
  { id: TOOL.ROPE, label: 'ROPE', key: '7' },
  { id: TOOL.PIN, label: 'PIN', key: '8' },
  { id: TOOL.GRAB, label: 'GRAB', key: '9' },
  { id: TOOL.BOMB, label: 'BOMB', key: '0' },
  { id: TOOL.ERASE, label: 'ERASE', key: 'x' },
];

export const PRESET_BUTTONS = [
  { id: 'tower', label: 'TOWER', key: 't' },
  { id: 'domino', label: 'DOMINO', key: 'd' },
  { id: 'swing', label: 'SWING', key: 's' },
  { id: 'bridge', label: 'BRIDGE', key: 'b' },
  { id: 'pyramid', label: 'PYRAMID', key: 'y' },
];

/**
 * Pixel rectangles for every clickable toolbar button, shared by the renderer (draws them)
 * and the input handler (hit-tests them), so the two can never disagree about a button.
 */
export function toolbarLayout() {
  const buttons = [];
  let x = 172;
  for (const tool of TOOL_BUTTONS) {
    buttons.push({ id: tool.id, label: tool.label, kind: 'tool', x, y: 6, w: 62, h: 26 });
    x += 68;
  }
  let px = 84;
  for (const preset of PRESET_BUTTONS) {
    buttons.push({ id: preset.id, label: preset.label, kind: 'preset', x: px, y: 36, w: 86, h: 24 });
    px += 92;
  }
  buttons.push({ id: 'gravity', label: 'GRAVITY', kind: 'action', x: 566, y: 36, w: 104, h: 24 });
  buttons.push({ id: 'pause', label: 'PAUSE', kind: 'action', x: 682, y: 36, w: 72, h: 24 });
  buttons.push({ id: 'slow', label: 'SLOW-MO', kind: 'action', x: 760, y: 36, w: 78, h: 24 });
  buttons.push({ id: 'reset', label: 'RESET', kind: 'action', x: 844, y: 36, w: 70, h: 24 });
  buttons.push({ id: 'clear', label: 'CLEAR', kind: 'action', x: 920, y: 36, w: 70, h: 24 });
  return buttons;
}

export const SCORE = {
  star: 100,
  goal: 50,
  tower: 25,
  towerCrates: 5,
};

/** The star target's home: it drifts here until a body knocks it loose. */
export const STAR = { x: 980, y: 220, r: 26 };
/** The basket zone a ball must land in: x, y, w, h in field coordinates. */
export const GOAL = { x: 1130, y: 596, w: 118, h: 88 };

export const PALETTE = {
  backdrop: '#141a26',
  skyTop: '#1d2b45',
  skyBottom: '#121826',
  ground: '#3a2f22',
  groundTop: '#6f9e4f',
  panel: '#202839',
  panelEdge: '#39445e',
  text: '#eef1f5',
  muted: '#9aa5b8',
  accent: '#f2c94c',
  wood: '#c98f4e',
  woodDark: '#9a6a33',
  woodLight: '#e0aa68',
  metal: '#9fb4c8',
  metalDark: '#5f7288',
  crate: '#d9a05b',
  rubber: '#e5534b',
  leaf: '#58b26a',
  rope: '#d8c49a',
  spring: '#f2c94c',
  star: '#ffd94a',
  goal: '#7dd3fc',
  danger: '#ff6b5e',
  ghost: 'rgba(238,241,245,0.35)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'gravity-yard.best';

/** A body's default spawn sizes, in field pixels. */
export const SPAWN = {
  box: 46,
  ball: 24,
  tri: 52,
  plankW: 120,
  plankH: 18,
  wheel: 30,
};
