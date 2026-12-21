// input.js — keyboard and mouse intent. Keys bank and pitch the aircraft,
// W/S work the throttle, and the mouse steers by offset from screen centre.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouseX = 0; // -1..1 offset from centre, 0 until the mouse first moves
    this.mouseY = 0;
    this.mouseActive = false;
    this.pressed = new Set(); // one-shot keys consumed by the main loop
    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
      if (!event.repeat) this.pressed.add(key);
      this.keys.add(key);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointermove', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouseY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      this.mouseActive = true;
    });
    canvas.addEventListener('pointerdown', (event) => {
      this.pressed.add('click');
      // Touch drag steers the same way mouse offset does.
      const rect = canvas.getBoundingClientRect();
      this.mouseX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouseY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      this.mouseActive = true;
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  /** True once per physical press of `key` (or 'click'), then consumed. */
  consume(key) {
    if (!this.pressed.has(key)) return false;
    this.pressed.delete(key);
    return true;
  }

  clearPressed() { this.pressed.clear(); }

  /**
   * Steering intent for the flight model. Held keys win over the mouse so a
   * parked pointer never fights the pilot; the mouse has a centre dead zone.
   */
  intent() {
    let roll = 0, pitch = 0, throttleDelta = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) roll -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) roll += 1;
    if (this.keys.has('arrowup')) pitch += 1;
    if (this.keys.has('arrowdown')) pitch -= 1;
    if (roll === 0 && pitch === 0 && this.mouseActive) {
      const dead = 0.08;
      if (Math.abs(this.mouseX) > dead) roll = Math.sign(this.mouseX) * Math.min(1, (Math.abs(this.mouseX) - dead) * 1.7);
      if (Math.abs(this.mouseY) > dead) pitch = -Math.sign(this.mouseY) * Math.min(1, (Math.abs(this.mouseY) - dead) * 1.7);
    }
    if (this.keys.has('w') || this.keys.has('shift')) throttleDelta += 1;
    if (this.keys.has('s') || this.keys.has('control')) throttleDelta -= 1;
    return { roll, pitch, throttleDelta };
  }
}
