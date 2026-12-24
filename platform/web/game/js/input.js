// Keyboard + mouse, or two thumbs. The engine reads `state` once per step.
const clampPitch = (v) => Math.max(0.02, Math.min(0.75, v));
export function createInput({ hud, look, joyZone, stick, fire, lockHint, touch, onPause, onMute }) {
  const st = { x: 0, y: 0, fire: false, run: false, turn: 0, yaw: 0, pitch: 0.3 }, keys = new Set(), knob = stick.firstElementChild;
  let on = false, locked = false, mouse = false, joy = null, view = null, thumb = false, ox = 0, oy = 0, lx = 0, ly = 0, jx = 0, jy = 0, seenLock = false;
  const k = (...a) => a.some((c) => keys.has(c));
  const upd = () => {
    st.x = Math.max(-1, Math.min(1, k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + jx)); st.y = Math.max(-1, Math.min(1, k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + jy));
    st.run = k('ShiftLeft', 'ShiftRight') || Math.hypot(jx, jy) > 0.92; st.turn = k('KeyQ') - k('KeyE'); st.fire = mouse || thumb || k('Space');
  };
  const drag = (dx, dy, sx, sy) => { st.yaw -= dx * sx; st.pitch = clampPitch(st.pitch + dy * sy); };
  const reset = () => { keys.clear(); mouse = thumb = false; joy = view = null; jx = jy = 0; stick.style.display = 'none'; fire.classList.remove('on'); upd(); };
  addEventListener('keydown', (e) => { if (!on) return; if (e.code === 'KeyM' && !e.repeat) return onMute(); if (e.code === 'KeyP' || (e.code === 'Escape' && !locked)) return onPause(); if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); keys.add(e.code); upd(); });
  addEventListener('keyup', (e) => { keys.delete(e.code); upd(); });
  addEventListener('blur', reset);
  const hint = () => { lockHint.hidden = !on || locked || touch; };
  document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === look; if (locked) seenLock = true; else { mouse = false; upd(); if (on && seenLock) { seenLock = false; onPause(); } } hint(); });   // Esc releases the mouse: pause with it
  look.addEventListener('pointerdown', (e) => {
    if (!on) return;
    if (e.pointerType === 'mouse') { if (!locked) { try { look.requestPointerLock?.()?.catch?.(() => {}); } catch {} } if (e.button === 0) { mouse = true; upd(); } return; }
    if (view === null) { view = e.pointerId; lx = e.clientX; ly = e.clientY; }
  });
  addEventListener('mousemove', (e) => { if (on && (locked || e.buttons) && !touch) drag(e.movementX, e.movementY, 0.0026, 0.002); });
  joyZone.addEventListener('pointerdown', (e) => { if (!on || joy !== null) return; joy = e.pointerId; ox = e.clientX; oy = e.clientY; stick.style.cssText = `display:block;left:${ox}px;top:${oy - joyZone.getBoundingClientRect().top}px`; knob.style.transform = ''; e.preventDefault(); });
  // the spray thumb can also aim
  fire.addEventListener('pointerdown', (e) => { if (!on) return; thumb = true; fire.classList.add('on'); if (view === null) { view = e.pointerId; lx = e.clientX; ly = e.clientY; } fire.dataset.id = e.pointerId; upd(); e.preventDefault(); });
  addEventListener('pointermove', (e) => {
    if (e.pointerId === joy) { let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy), m = 52; if (d > m) { dx *= m / d; dy *= m / d; } jx = dx / m; jy = -dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`; upd(); }
    else if (e.pointerId === view && e.pointerType !== 'mouse') { drag(e.clientX - lx, e.clientY - ly, 0.0062, 0.004); lx = e.clientX; ly = e.clientY; }
  });
  const end = (e) => {
    if (e.pointerType === 'mouse' && e.button === 0) mouse = false;
    if (e.pointerId === joy) { joy = null; jx = jy = 0; stick.style.display = 'none'; }
    if (e.pointerId === view) view = null;
    if (String(e.pointerId) === fire.dataset.id) { thumb = false; fire.classList.remove('on'); }
    upd();
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  hud.addEventListener('contextmenu', (e) => e.preventDefault());
  return { state: st, set(v) { on = v; reset(); seenLock = false; if (!v && document.pointerLockElement) document.exitPointerLock(); hint(); } };
}
