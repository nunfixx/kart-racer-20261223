// Keyboard input: held keys for driving, edge-triggered presses for menus
// and item use. Arrows and WASD both drive; Space drifts; E fires the item.

const DRIVE_KEYS = {
  ArrowUp: 'throttle', KeyW: 'throttle',
  ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'drift', ShiftLeft: 'drift', ShiftRight: 'drift',
};

export function createInput(onPress) {
  const held = { throttle: false, brake: false, left: false, right: false, drift: false };
  let itemQueued = false;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (DRIVE_KEYS[event.code]) event.preventDefault();
      return;
    }
    const drive = DRIVE_KEYS[event.code];
    if (drive) {
      held[drive] = true;
      event.preventDefault();
      return;
    }
    if (event.code === 'KeyE') itemQueued = true;
    onPress(event.code);
  });
  window.addEventListener('keyup', (event) => {
    const drive = DRIVE_KEYS[event.code];
    if (drive) held[drive] = false;
  });
  window.addEventListener('blur', () => {
    for (const key of Object.keys(held)) held[key] = false;
  });

  return {
    /** Snapshot for one simulation step; consumes a queued item press. */
    read() {
      const input = {
        steer: (held.right ? 1 : 0) - (held.left ? 1 : 0),
        throttle: held.throttle,
        brake: held.brake,
        drift: held.drift,
        item: itemQueued,
      };
      itemQueued = false;
      return input;
    },
  };
}
