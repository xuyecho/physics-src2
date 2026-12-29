// Mouse, touch and keyboard input: which tool is picked, where the pointer is, and what a
// press-drag-release means for that tool. It calls into the world (spawn, link, pin, erase,
// explode) and owns the mouse-grab spring the physics step follows. Toolbar clicks are
// hit-tested against the same layout the renderer draws (see config.toolbarLayout).
import { FIELD, TOOL, TOOL_BUTTONS, PRESET_BUTTONS, toolbarLayout } from './config.js';
import { bodyPoint, wakeBody } from './physics.js';

export const ACTION_PAUSE = 1;

export function createInput(canvas, world, hooks) {
  const ui = hooks.ui;
  let tool = TOOL.BOX;
  let pointer = { x: 0, y: 0, down: false };
  let drag = null; // { kind, startX, startY, body, lx, ly }
  let grab = null; // { body, lx, ly, x, y } — the mouse spring, read by the physics step.
  let actions = 0;

  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * FIELD.width,
      y: ((clientY - rect.top) / rect.height) * FIELD.height,
    };
  }

  function toolbarHit(x, y) {
    for (const b of toolbarLayout()) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
    }
    return null;
  }

  function pressToolbar(button) {
    if (button.kind === 'tool') {
      tool = button.id;
      ui.message = `Tool: ${button.label}`;
      ui.messageTimer = 1;
    } else if (button.kind === 'preset') {
      world.applyPreset(button.id);
    } else if (button.id === 'gravity') {
      world.cycleGravity();
    } else if (button.id === 'pause') {
      actions |= ACTION_PAUSE;
    } else if (button.id === 'slow') {
      world.state.slowmo = !world.state.slowmo;
    } else if (button.id === 'reset') {
      world.reset();
      ui.started = false;
    } else if (button.id === 'clear') {
      world.clearDynamic();
    }
  }

  function onPointerDown(event) {
    const p = toField(event.clientX, event.clientY);
    pointer = { x: p.x, y: p.y, down: true };
    canvas.setPointerCapture?.(event.pointerId);
    ui.started = true;
    const button = toolbarHit(p.x, p.y);
    if (button) {
      pressToolbar(button);
      return;
    }
    if (p.y < FIELD.toolbarH) return;
    if (tool === TOOL.BOX || tool === TOOL.BALL || tool === TOOL.TRI || tool === TOOL.PLANK || tool === TOOL.WHEEL) {
      world.spawnBody(tool, p.x, p.y);
      drag = { kind: 'spawn', startX: p.x, startY: p.y, body: null, lx: 0, ly: 0 };
    } else if (tool === TOOL.GRAB) {
      const body = world.bodyAt(p.x, p.y);
      if (body) {
        wakeBody(body);
        const local = toLocal(body, p.x, p.y);
        grab = { body, lx: local.x, ly: local.y, x: p.x, y: p.y };
      }
      drag = { kind: 'grab', startX: p.x, startY: p.y, body, lx: 0, ly: 0 };
    } else if (tool === TOOL.SPRING || tool === TOOL.ROPE) {
      const body = world.bodyAt(p.x, p.y);
      drag = { kind: tool, startX: p.x, startY: p.y, body, lx: 0, ly: 0 };
    } else if (tool === TOOL.PIN) {
      const body = world.bodyAt(p.x, p.y);
      if (body) world.pinBody(body, p.x, p.y);
      drag = { kind: 'pin', startX: p.x, startY: p.y, body, lx: 0, ly: 0 };
    } else if (tool === TOOL.BOMB) {
      world.explode(p.x, p.y);
      drag = { kind: 'bomb', startX: p.x, startY: p.y, body: null, lx: 0, ly: 0 };
    } else if (tool === TOOL.ERASE) {
      world.eraseAt(p.x, p.y);
      drag = { kind: 'erase', startX: p.x, startY: p.y, body: null, lx: 0, ly: 0 };
    }
  }

  function onPointerMove(event) {
    const p = toField(event.clientX, event.clientY);
    pointer.x = p.x;
    pointer.y = p.y;
    if (grab) {
      grab.x = p.x;
      grab.y = p.y;
    }
    if (drag && drag.kind === 'erase' && pointer.down) world.eraseAt(p.x, p.y);
  }

  function onPointerUp(event) {
    const p = toField(event.clientX, event.clientY);
    pointer.down = false;
    if (drag && (drag.kind === TOOL.SPRING || drag.kind === TOOL.ROPE)) {
      const target = world.bodyAt(p.x, p.y);
      if (drag.body && target) {
        if (drag.kind === TOOL.SPRING) world.linkSpring(drag.body, drag.startX, drag.startY, target, p.x, p.y);
        else world.linkRope(drag.body, drag.startX, drag.startY, target, p.x, p.y);
      }
    }
    drag = null;
    grab = null;
  }

  function toLocal(body, x, y) {
    const c = Math.cos(-body.angle);
    const s = Math.sin(-body.angle);
    const dx = x - body.x;
    const dy = y - body.y;
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    if (key === ' ' || key === 'p') {
      actions |= ACTION_PAUSE;
      event.preventDefault();
      return;
    }
    for (const t of TOOL_BUTTONS) if (t.key === key) tool = t.id;
    for (const p of PRESET_BUTTONS) if (p.key === key) world.applyPreset(p.id);
    if (key === 'g') world.cycleGravity();
    if (key === 'l') world.state.slowmo = !world.state.slowmo;
    if (key === 'r') {
      world.reset();
      ui.started = false;
    }
    if (key === 'c') world.clearDynamic();
    ui.started = true;
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  // Right-click erases under the cursor, whatever tool is picked.
  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    const p = toField(event.clientX, event.clientY);
    world.eraseAt(p.x, p.y);
  });

  return {
    get tool() {
      return tool;
    },
    set tool(value) {
      tool = value;
    },
    get pointer() {
      return pointer;
    },
    get drag() {
      return drag;
    },
    get grab() {
      return grab;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    // Exposed for the screenshot scenes: aim the drag line the renderer draws.
    dragLine() {
      if (!drag || (drag.kind !== TOOL.SPRING && drag.kind !== TOOL.ROPE)) return null;
      if (!drag.body) return null;
      const from = bodyPoint(drag.body, 0, 0);
      return { x1: drag.startX, y1: drag.startY, x2: pointer.x, y2: pointer.y, kind: drag.kind, body: drag.body };
    },
  };
}
