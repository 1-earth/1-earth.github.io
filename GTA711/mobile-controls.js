/* Mobile twin-stick → keys[KeyW/S/A/D], mouse.wx/wy, mouse.down */
'use strict';

const STICK_MAX_R = 55;
const MOVE_DEADZONE = 0.22;
const FIRE_DEADZONE = 0.30;
const AIM_WORLD_R = 100;

const isMobile = ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0)
  && Math.min(window.innerWidth, window.innerHeight) <= 900;
if (isMobile) document.body.classList.add('mobile');

const sticks = {
  move: { active: false, id: -1, baseX: 0, baseY: 0, vx: 0, vy: 0 },
  aim: { active: false, id: -1, baseX: 0, baseY: 0, vx: 0, vy: 0, angle: 0, mag: 0 },
};
const touchSetKeys = new Set();
let lastAimWorld = null;

function haptic(ms) {
  if (!isMobile || !navigator.vibrate) return;
  try { navigator.vibrate(ms); } catch (_) {}
}

function attachJoystick(zoneEl, baseEl, knobEl, which) {
  if (!zoneEl || !baseEl || !knobEl) return;
  const state = sticks[which];
  const wellEl = zoneEl.querySelector('.stick-well');
  function placeWell(x, y) {
    if (wellEl) { wellEl.style.left = x + 'px'; wellEl.style.top = y + 'px'; }
  }
  function placeBase(x, y) {
    baseEl.style.left = x + 'px';
    baseEl.style.top = y + 'px';
  }
  function placeKnob(x, y) {
    knobEl.style.left = x + 'px';
    knobEl.style.top = y + 'px';
  }
  function resetVisuals() {
    const r = zoneEl.getBoundingClientRect();
    const cx = r.width / 2, cy = r.height / 2;
    state.baseX = cx;
    state.baseY = cy;
    placeWell(cx, cy);
    placeBase(cx, cy);
    placeKnob(cx, cy);
    baseEl.classList.remove('active');
  }
  resetVisuals();
  window.addEventListener('resize', resetVisuals);
  window.addEventListener('orientationchange', () => setTimeout(resetVisuals, 120));

  zoneEl.addEventListener('touchstart', e => {
    e.preventDefault();
    if (state.active) return;
    const t = e.changedTouches[0];
    const r = zoneEl.getBoundingClientRect();
    const lx = t.clientX - r.left;
    const ly = t.clientY - r.top;
    state.active = true;
    state.id = t.identifier;
    state.baseX = lx;
    state.baseY = ly;
    state.vx = 0;
    state.vy = 0;
    if (which === 'aim') state.mag = 0;
    baseEl.classList.add('active');
    placeWell(lx, ly);
    placeBase(lx, ly);
    placeKnob(lx, ly);
  }, { passive: false });

  zoneEl.addEventListener('touchmove', e => {
    e.preventDefault();
    if (!state.active) return;
    const r = zoneEl.getBoundingClientRect();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier !== state.id) continue;
      const lx = t.clientX - r.left;
      const ly = t.clientY - r.top;
      let dx = lx - state.baseX;
      let dy = ly - state.baseY;
      const d = Math.hypot(dx, dy);
      const clamped = Math.min(d, STICK_MAX_R);
      if (d > 0) { dx = dx / d * clamped; dy = dy / d * clamped; }
      placeKnob(state.baseX + dx, state.baseY + dy);
      state.vx = dx / STICK_MAX_R;
      state.vy = dy / STICK_MAX_R;
      if (which === 'aim') {
        state.mag = Math.hypot(state.vx, state.vy);
        if (state.mag > 0.01) state.angle = Math.atan2(state.vy, state.vx);
      }
      break;
    }
  }, { passive: false });

  const release = e => {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier !== state.id) continue;
      state.active = false;
      state.id = -1;
      state.vx = 0;
      state.vy = 0;
      if (which === 'aim') state.mag = 0;
      resetVisuals();
      break;
    }
  };
  zoneEl.addEventListener('touchend', release, { passive: false });
  zoneEl.addEventListener('touchcancel', release, { passive: false });
}

function clearTouch() {
  sticks.move.active = false;
  sticks.move.id = -1;
  sticks.move.vx = sticks.move.vy = 0;
  sticks.aim.active = false;
  sticks.aim.id = -1;
  sticks.aim.vx = sticks.aim.vy = 0;
  sticks.aim.mag = 0;
  for (const k of touchSetKeys) {
    if (typeof keys !== 'undefined') keys[k] = false;
  }
  touchSetKeys.clear();
  if (typeof mouse !== 'undefined') mouse.down = false;
}

function applyTouchInput() {
  if (!isMobile) return;
  for (const k of touchSetKeys) {
    keys[k] = false;
  }
  touchSetKeys.clear();

  if (typeof mapActive === 'function' && mapActive()) {
    mouse.down = false;
    return;
  }

  if (sticks.move.active) {
    if (sticks.move.vy < -MOVE_DEADZONE) { keys.KeyW = true; touchSetKeys.add('KeyW'); }
    if (sticks.move.vy > MOVE_DEADZONE) { keys.KeyS = true; touchSetKeys.add('KeyS'); }
    if (sticks.move.vx < -MOVE_DEADZONE) { keys.KeyA = true; touchSetKeys.add('KeyA'); }
    if (sticks.move.vx > MOVE_DEADZONE) { keys.KeyD = true; touchSetKeys.add('KeyD'); }
  }

  mouse.down = sticks.aim.active && sticks.aim.mag > FIRE_DEADZONE;
}

function applyTouchAim() {
  if (!isMobile || typeof P === 'undefined' || typeof cam === 'undefined') return;
  const v = P.veh;
  const px = v ? v.x : P.x;
  const py = v ? v.y : P.y;
  const R = AIM_WORLD_R;

  if (sticks.aim.active && sticks.aim.mag > 0.05) {
    // Screen stick: -vx so left/right matches chase camera (vx was mirrored vs desktop mouse).
    const worldAim = Math.atan2(sticks.aim.vy, -sticks.aim.vx) + (Math.PI / 2) + cam.yaw;
    lastAimWorld = {
      x: px + Math.cos(worldAim) * R,
      y: py + Math.sin(worldAim) * R,
    };
  } else if (lastAimWorld) {
    const ang = Math.atan2(lastAimWorld.y - py, lastAimWorld.x - px);
    lastAimWorld = { x: px + Math.cos(ang) * R, y: py + Math.sin(ang) * R };
  } else {
    const worldAim = cam.yaw;
    lastAimWorld = { x: px + Math.cos(worldAim) * R, y: py + Math.sin(worldAim) * R };
  }
  mouse.wx = lastAimWorld.x;
  mouse.wy = lastAimWorld.y;
}

function updateAim() {
  if (isMobile) applyTouchAim();
  else aimPoint();
}

function initMobileControls() {
  if (!isMobile) return;

  document.addEventListener('touchmove', e => {
    if (e.target.closest('#menu button, #menu a, #go, #rebuild, #debug, #dbgHot')) return;
    e.preventDefault();
  }, { passive: false });

  const canvas = document.getElementById('view');
  if (canvas) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  }

  attachJoystick(
    document.querySelector('#pad .stick-zone.left'),
    document.getElementById('leftBase'),
    document.getElementById('leftKnob'),
    'move'
  );
  attachJoystick(
    document.querySelector('#pad .stick-zone.right'),
    document.getElementById('rightBase'),
    document.getElementById('rightKnob'),
    'aim'
  );

  const ibtn = document.getElementById('interactBtn');
  if (ibtn) {
    const doInteract = () => {
      if (typeof interact === 'function') interact();
      haptic(15);
    };
    ibtn.addEventListener('click', doInteract);
    ibtn.addEventListener('touchend', e => { e.preventDefault(); doInteract(); }, { passive: false });
  }

  const pbtn = document.getElementById('pauseBtn');
  if (pbtn) {
    const doPause = () => {
      if (typeof started === 'undefined' || !started || typeof pause !== 'function') return;
      if (running) { pause(true); clearTouch(); }
      else pause(false);
      haptic(12);
    };
    pbtn.addEventListener('click', () => { if (typeof started !== 'undefined' && started) doPause(); });
    pbtn.addEventListener('touchend', e => {
      e.preventDefault();
      if (typeof started !== 'undefined' && started) doPause();
    }, { passive: false });
  }
}

window.MobileControls = {
  isMobile,
  sticks,
  applyTouchInput,
  applyTouchAim,
  updateAim,
  clearTouch,
  haptic,
  get lastAimWorld() { return lastAimWorld; },
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobileControls);
} else {
  initMobileControls();
}