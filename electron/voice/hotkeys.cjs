/**
 * Right Ctrl gestures (spec §13.2): hold alone = dictation, double tap = voice command.
 * Fed raw key down/up codes from uiohook-napi. Any other key pressed while Right Ctrl is down
 * turns it into a normal shortcut (Ctrl+C, Ctrl+Shift+T...): nothing starts, or dictation is cancelled.
 */
const { EventEmitter } = require('events');

function createCtrlGesture({ rightCtrl, holdMs = 250, tapMs = 250, doubleGapMs = 350, now = () => Date.now() } = {}) {
  const em = new EventEmitter();
  let down = false;
  let downAt = 0;
  let polluted = false; // another key was pressed during this press
  let dictating = false;
  let holdTimer = null;
  let lastTapAt = -Infinity;

  function keyDown(code) {
    if (code === rightCtrl) {
      if (down) return; // auto-repeat
      down = true;
      downAt = now();
      polluted = false;
      holdTimer = setTimeout(() => {
        holdTimer = null;
        if (down && !polluted) {
          dictating = true;
          lastTapAt = -Infinity;
          em.emit('dictation-start');
        }
      }, holdMs);
      return;
    }
    if (down) {
      polluted = true;
      lastTapAt = -Infinity;
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (dictating) {
        dictating = false;
        em.emit('dictation-cancel');
      }
    }
  }

  function keyUp(code) {
    if (code !== rightCtrl || !down) return;
    down = false;
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    if (dictating) {
      dictating = false;
      em.emit('dictation-stop');
      return;
    }
    if (polluted) return;
    const t = now();
    if (t - downAt <= tapMs) {
      if (t - lastTapAt <= doubleGapMs + tapMs) {
        lastTapAt = -Infinity;
        em.emit('command');
      } else {
        lastTapAt = t;
      }
    }
  }

  return { keyDown, keyUp, on: (e, cb) => em.on(e, cb), isDictating: () => dictating };
}

module.exports = { createCtrlGesture };
