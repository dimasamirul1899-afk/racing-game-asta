// Asta Circuit Rush — keyboard (and button) input.
// Tracks the keys the race cares about and turns them into one normalised
// input object per frame. Also owns the "press any key to start" hook the
// title screen uses, and the mute toggle.

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'handbrake',
};

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered, consumed by the game loop
    this.onFirstGesture = null;
    this._gestured = false;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      this._noteGesture();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('pointerdown', () => this._noteGesture(), { passive: true });
  }

  _noteGesture() {
    if (!this._gestured) {
      this._gestured = true;
      if (this.onFirstGesture) this.onFirstGesture();
    }
  }

  held(action) {
    for (const [code, name] of Object.entries(KEYMAP)) {
      if (name === action && this.keys.has(code)) return true;
    }
    return false;
  }

  // True once per physical key press; the game loop clears it each frame.
  wasPressed(code) {
    return this.pressed.has(code);
  }

  endFrame() {
    this.pressed.clear();
  }

  // Normalised driving input for the player car.
  driving() {
    return {
      throttle: this.held('up') ? 1 : 0,
      brake: this.held('down') ? 1 : 0,
      steer: (this.held('left') ? -1 : 0) + (this.held('right') ? 1 : 0),
      handbrake: this.held('handbrake'),
    };
  }
}
