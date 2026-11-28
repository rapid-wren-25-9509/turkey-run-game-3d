// Keyboard and pointer input. Held keys give a steering direction; one-shot
// presses (jump, duck, start, pause) are queued as bit flags and taken once by
// the loop, so a press between two frames is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_JUMP = 4;
export const ACTION_DUCK = 8;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const JUMP = new Set(['ArrowUp', 'KeyW', 'Space']);
const DUCK = new Set(['ArrowDown', 'KeyS']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target) {
  let left = false;
  let right = false;
  let duckHeld = false;
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (JUMP.has(event.code)) {
      if (!event.repeat) actions |= ACTION_JUMP;
      // Space also confirms on menus; the loop decides by screen.
      if (event.code === 'Space' && !event.repeat) actions |= ACTION_CONFIRM;
    } else if (DUCK.has(event.code)) {
      duckHeld = true;
      if (!event.repeat) actions |= ACTION_DUCK;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (DUCK.has(event.code)) duckHeld = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    duckHeld = false;
  });
  // Clicking the canvas confirms (start / restart); steering buttons are DOM and
  // wire themselves through the queue methods below.
  target.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  return {
    /** -1 for left, 1 for right, 0 for neither or both. */
    direction() {
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    duckHeld() {
      return duckHeld;
    },
    /** Queue a jump (used by the on-screen JUMP button). */
    queueJump() {
      actions |= ACTION_JUMP;
    },
    /** Queue a duck (used by the on-screen DUCK button). */
    queueDuck() {
      actions |= ACTION_DUCK;
      duckHeld = true;
      window.setTimeout(() => { duckHeld = false; }, 450);
    },
    /** Queue a lane step (used by the on-screen arrow buttons). */
    queueLane(step) {
      if (step < 0) left = true;
      else right = true;
      window.setTimeout(() => { left = false; right = false; }, 180);
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
