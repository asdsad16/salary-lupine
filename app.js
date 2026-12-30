'use strict';
const PREFIX = 'lupine:';
// 게임 저장·계정. 1.0부터 새 이름으로 처음부터 시작 (0.x 저장은 읽지 않음). 메모·소리 설정은 PREFIX 그대로
const SAVE = 'lupine1:';
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
let wasm;

const text = (p, n) => new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, p, n));
function put(s) {
  const b = new TextEncoder().encode(s);
  const p = wasm.alloc(b.length);
  new Uint8Array(wasm.memory.buffer, p, b.length).set(b);
  return [p, b.length];
}
const env = {
  now_ms: () => Date.now(),
  store: (np, nl, dp, dl) => { try { localStorage.setItem(SAVE + text(np, nl), text(dp, dl)); } catch (e) { console.warn(e); } },
};

/* ---------- 입력 ---------- */
let flag = false;
function press(name) {
  const code = { esc: 27, space: 32, enter: 10, back: 8 }[name] ?? name.charCodeAt(0);
  wasm.key(code);
}

// 버튼: 누르는 순간 입력 (손가락 여러 개 동시에)
function bindButton(b) {
  b.addEventListener('pointerdown', e => {
    e.preventDefault();
    b.classList.add('on');
    if (b.dataset.key === 'z') wasm.fire(1);
    press(b.dataset.key);
    navigator.vibrate?.(8);
  });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => { b.classList.remove('on'); if (b.dataset.key === 'z') wasm.fire(0); });
}

// 조이스틱: 8방향. 제자리에 고정 (사용자 12/30). 왼쪽 영역 어디를 대도 조이스틱 중심에서 본 방향
const zone = document.getElementById('zone');
const stick = document.getElementById('stick');
const knob = document.getElementById('knob');
let stickId = null, stickBits = 0, originX = 0, originY = 0;
function moveStick(e) {
  const half = stick.offsetWidth / 2;
  const x = (e.clientX - originX) / half;
  const y = (e.clientY - originY) / half;
  const d = Math.hypot(x, y);
  let bits = 0;
  if (d > 0.22) {
    const [ux, uy] = [x / d, y / d];
    if (ux < -0.38) bits |= 1;
    if (ux > 0.38) bits |= 2;
    if (uy < -0.38) bits |= 4;
    if (uy > 0.38) bits |= 8;
  }
  const k = d > 0.62 ? 0.62 / d : 1;
  knob.style.transform = `translate(${x * k * half}px, ${y * k * half}px)`;
  if (bits !== stickBits) { stickBits = bits; wasm.dirs(bits); }
}
function endStick() {
  stickId = null;
  stickBits = 0;
  knob.style.transform = '';
  stick.classList.remove('on');
  releaseRing();
  wasm.dirs(0);
}

// 원형 방향키: 손가락마다 중심에서 본 방향을 따라감 (미끄러뜨려 바꾸기, 두 개 눌러 대각선)
// 누르고 있으면 1초 뒤부터 0.25초마다 다시 누른 것으로 (사용자 12/30)
const ring = document.getElementById('ring');
const fingers = new Map();
let ringBits = 0, repeatTimer = 0;
function paintRing() {
  for (const k of ring.children) k.classList.toggle('on', ringBits === Number(k.dataset.d));
}
function releaseRing() {
  fingers.clear();
  clearTimeout(repeatTimer);
  ringBits = 0;
  paintRing();
}
function repeat() {
  wasm.dirs(0);
  wasm.dirs(ringBits);
  repeatTimer = setTimeout(repeat, 250);
}
function applyRing() {
  const bits = [...fingers.values()].reduce((a, b) => a | b, 0);
  if (bits === ringBits) return;
  ringBits = bits;
  paintRing();
  wasm.dirs(bits);
  clearTimeout(repeatTimer);
  if (bits) repeatTimer = setTimeout(repeat, 1000);
}
// 가운데 구멍은 아무것도 아님. 조각 사이 틈에서는 끊기지 않게 각도로 가름
function ringDir(e) {
  const r = ring.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
  if (Math.hypot(x, y) < 0.17) return 0;
  // 8방향. 상하좌우 조각이 넓으므로 축에서 27도까지는 한 방향, 그 사이(36도)는 대각선
  const deg = Math.atan2(y, x) * 180 / Math.PI;
  const axis = Math.round(deg / 90) * 90;
  const [h, v] = [x < 0 ? 1 : 2, y < 0 ? 4 : 8];
  if (Math.abs(deg - axis) > 27) return h | v;
  return axis % 180 === 0 ? h : v;
}
function moveFinger(e) {
  const d = ringDir(e);
  if (fingers.get(e.pointerId) === d) return;
  fingers.set(e.pointerId, d);
  if (d) navigator.vibrate?.(8);
  applyRing();
}
ring.addEventListener('pointerdown', e => {
  e.preventDefault();
  e.stopPropagation();
  ring.setPointerCapture(e.pointerId);
  moveFinger(e);
});
ring.addEventListener('pointermove', e => { if (fingers.has(e.pointerId)) moveFinger(e); });
for (const t of ['pointerup', 'pointercancel']) ring.addEventListener(t, e => {
  if (fingers.delete(e.pointerId)) applyRing();
});
zone.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (stickId !== null || e.target.id === 'padMode' || zone.classList.contains('ring')) return;
  stickId = e.pointerId;
  zone.setPointerCapture(stickId);
  const r = stick.getBoundingClientRect();
  [originX, originY] = [r.left + r.width / 2, r.top + r.height / 2];
  stick.classList.add('on');
  moveStick(e);
});
zone.addEventListener('pointermove', e => { if (e.pointerId === stickId) moveStick(e); });
for (const t of ['pointerup', 'pointercancel']) zone.addEventListener(t, e => { if (e.pointerId === stickId) endStick(); });

// 화면 터치 = 마우스. 그림은 비율을 지켜 가운데에 놓이므로 그만큼 빼고 계산
let touchId = null;
function toGame(e) {
  const r = cv.getBoundingClientRect();
  const k = Math.min(r.width / cv.width, r.height / cv.height);
  return [Math.floor((e.clientX - r.left - (r.width - cv.width * k) / 2) / k), Math.floor((e.clientY - r.top - (r.height - cv.height * k) / 2) / k)];
}
cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (touchId !== null) return;
  touchId = e.pointerId;
  cv.setPointerCapture(touchId);
  const [x, y] = toGame(e);
  wasm.pointer(x, y, flag || e.button === 2 ? 3 : 1);
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId === touchId || e.pointerType === 'mouse') wasm.pointer(...toGame(e), 0);
});
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, e => {
  if (e.pointerId !== touchId) return;
  touchId = null;
  wasm.pointer(...toGame(e), 2);
});
cv.addEventListener('wheel', e => wasm.wheel(Math.sign(e.deltaY)), { passive: true });
document.addEventListener('contextmenu', e => { if (!['TEXTAREA', 'INPUT'].includes(e.target.tagName)) e.preventDefault(); });

// 진짜 키보드 (PC 브라우저)
const held = new Set();
const DIRS = { ArrowLeft: 1, ArrowRight: 2, ArrowUp: 4, ArrowDown: 8, KeyA: 1, KeyD: 2, KeyW: 4, KeyS: 8 };
const sendDirs = () => wasm.dirs([...held].reduce((b, k) => b | DIRS[k], 0));
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.target.tagName === 'TEXTAREA') { if (e.code === 'Backquote' && !e.shiftKey) { e.preventDefault(); memo(false); } return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Backquote') { e.preventDefault(); if (!e.repeat) memo(true); return; }
  if (e.code in DIRS) { e.preventDefault(); held.add(e.code); sendDirs(); if (e.code.startsWith('Arrow')) return; }
  if (e.repeat) return;
  if (e.code === 'KeyZ') wasm.fire(1);
  const special = { Enter: 'enter', Space: 'space', Escape: 'esc', Backspace: 'back' }[e.code];
  let k = special ?? null;
  if (!k && /^Key[A-Z]$/.test(e.code)) k = e.code[3].toLowerCase();
  if (!k && /^(Digit|Numpad)\d$/.test(e.code)) k = e.code.at(-1);
  if (!k && ",.;/[]'".includes(e.key)) k = e.key;
  if (k) { e.preventDefault(); press(k); }
});
addEventListener('blur', () => wasm.fire(0));
addEventListener('keyup', e => { if (e.code === 'KeyZ') wasm.fire(0); if (held.delete(e.code)) sendDirs(); });

/* ---------- 위쪽 버튼 ---------- */
// 그 버튼에서 누르고 뗀 것만 인정 (다른 곳에서 시작한 터치는 무시)
function onTap(b, f) {
  let armed = false;
  b.addEventListener('pointerdown', e => { e.preventDefault(); armed = true; });
  b.addEventListener('pointerup', () => { if (armed) f(); armed = false; });
  b.addEventListener('pointercancel', () => { armed = false; });
}
const flagBtn = document.getElementById('flag');
onTap(flagBtn, () => { flag = !flag; flagBtn.classList.toggle('on', flag); });
// 방향 조작: 원형 방향키 ↔ 조이스틱 (기기에 기억)
const modeBtn = document.getElementById('padMode');
let useStick = localStorage.getItem(PREFIX + 'pad') === 'stick';
function showMode() {
  zone.classList.toggle('ring', !useStick);
  modeBtn.textContent = `${useStick ? '조이스틱' : '방향키'} ⇄`;
}
showMode();
onTap(modeBtn, () => {
  useStick = !useStick;
  localStorage.setItem(PREFIX + 'pad', useStick ? 'stick' : 'ring');
  endStick();
  showMode();
});
const keys = document.getElementById('keys');
for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'back', 'close']) {
  const b = document.createElement('button');
  b.textContent = k === 'back' ? '⌫' : k === 'close' ? '닫기' : k;
  if (k === 'close') onTap(b, () => keys.classList.remove('show'));
  else { b.dataset.key = k; }
  keys.append(b);
}
onTap(document.getElementById('num'), () => keys.classList.toggle('show'));
document.querySelectorAll('button[data-key]').forEach(bindButton);

/* ---------- 메모 ---------- */
const memoBox = document.getElementById('memo');
const memoText = document.getElementById('memoText');
memoText.value = localStorage.getItem(PREFIX + 'memo.txt') ?? '';
memoText.addEventListener('input', () => localStorage.setItem(PREFIX + 'memo.txt', memoText.value));
function memo(on) {
  memoBox.classList.toggle('show', on);
  keys.classList.remove('show');
  held.clear();
  endStick();
  wasm.set_memo(on ? 1 : 0);
  wasm.fire(0);
  syncSound();
  if (!on) memoText.blur();
}
onTap(document.getElementById('memoBtn'), () => memo(true));
onTap(document.getElementById('memoClose'), () => memo(false));

/* ---------- 소리 ---------- */
// 기본은 음소거. 브라우저는 손을 뗀 뒤(pointerup)나 키를 눌러야 소리를 열어 줌
const soundBtn = document.getElementById('soundBtn');
let soundOn = localStorage.getItem(PREFIX + 'sound') === '1';
let audioCtx = null, audioAt = 0;
function wantSound() { return soundOn && !document.hidden && !memoBox.classList.contains('show'); }
function syncSound() {
  soundBtn.textContent = soundOn ? '🔊' : '🔇';
  soundBtn.classList.toggle('on', soundOn);
  if (!audioCtx) return;
  if (wantSound()) audioCtx.resume();
  else audioCtx.suspend();
}
function unlock() {
  if (!wantSound()) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!audioCtx && Ctx) audioCtx = new Ctx();
  audioCtx?.resume();
}
addEventListener('pointerup', unlock, true);
addEventListener('keydown', unlock, true);
onTap(soundBtn, () => {
  soundOn = !soundOn;
  localStorage.setItem(PREFIX + 'sound', soundOn ? '1' : '0');
  wasm.set_sound(soundOn ? 1 : 0);
  unlock();
  syncSound();
});
const RATE = 22050, CHUNK = 1102;
function pumpSound() {
  if (!wantSound() || audioCtx?.state !== 'running') return;
  if (audioAt < audioCtx.currentTime) audioAt = audioCtx.currentTime + 0.02;
  while (audioAt < audioCtx.currentTime + 0.12) {
    const p = wasm.audio(CHUNK);
    const pcm = new Int16Array(wasm.memory.buffer, p, CHUNK);
    const buf = audioCtx.createBuffer(1, CHUNK, RATE);
    const out = buf.getChannelData(0);
    for (let i = 0; i < CHUNK; i++) out[i] = pcm[i] / 32768;
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(audioCtx.destination);
    src.start(audioAt);
    audioAt += CHUNK / RATE;
  }
}

/* ---------- 계정·서버 저장 ---------- */
const accountBox = document.getElementById('account');
const msg = document.getElementById('msg');
const fields = ['uid', 'upw', 'inv'].map(id => document.getElementById(id));
const readText = n => text(wasm.text_ptr(), n);
function account(action) {
  wasm.account(action, ...put(fields.map(f => f.value.replaceAll('\n', '')).join('\n')));
}
onTap(document.getElementById('login'), () => account(1));
onTap(document.getElementById('signup'), () => account(2));
onTap(document.getElementById('accountClose'), () => account(0));
fields.forEach(f => f.addEventListener('keydown', e => { if (e.key === 'Enter') account(1); }));
// 로그인한 뒤의 '지금 저장·로그아웃'은 게임 화면에 그리므로 입력창은 로그인 전에만
function syncAccount() {
  const s = JSON.parse(readText(wasm.account_state()));
  const show = s.form && !s.id;
  if (show !== accountBox.classList.contains('show')) {
    accountBox.classList.toggle('show', show);
    held.clear();
    endStick();
    if (!show) { fields[1].value = ''; document.activeElement?.blur(); }
  }
  if (show && msg.textContent !== s.message) msg.textContent = s.message;
}
async function pumpNet(keepalive = false) {
  const n = wasm.net_take();
  if (!n) return;
  const r = JSON.parse(readText(n));
  let status = 0, body = '';
  try {
    const headers = { 'content-type': 'application/json' };
    if (r.token) headers.authorization = `Bearer ${r.token}`;
    const res = await fetch(r.url, { method: r.method, headers, body: r.method === 'GET' ? undefined : r.body, cache: 'no-store', signal: AbortSignal.timeout(15000), keepalive: keepalive && r.body.length < 60000 });
    status = res.status;
    body = await res.text();
  } catch (e) { console.warn(e); }
  wasm.net_done(status, ...put(body));
}
function leave() {
  wasm.leave();
  pumpNet(true);
}

/* ---------- 돌리기 ---------- */
const STEP = 1000 / 30;
let last = 0, acc = 0, image = null;
function frame(t) {
  acc = Math.min(acc + (last ? t - last : STEP), STEP * 4);
  last = t;
  while (acc >= STEP) { wasm.tick(); acc -= STEP; }
  const p = wasm.render();
  const w = wasm.screen_w(), h = wasm.screen_h();
  if (cv.width !== w || cv.height !== h || !image) {
    cv.width = w;
    cv.height = h;
    image = ctx.createImageData(w, h);
  }
  image.data.set(new Uint8Array(wasm.memory.buffer, p, w * h * 4));
  ctx.putImageData(image, 0, 0);
  pumpSound();
  syncAccount();
  pumpNet();
  requestAnimationFrame(frame);
}

async function start() {
  const bytes = await (await fetch('lupine.wasm')).arrayBuffer();
  wasm = (await WebAssembly.instantiate(bytes, { env })).instance.exports;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith(SAVE) && k.endsWith('.json')) wasm.preload(...put(k.slice(SAVE.length)), ...put(localStorage.getItem(k)));
  }
  wasm.init();
  wasm.set_sound(soundOn ? 1 : 0);
  syncSound();
  document.addEventListener('visibilitychange', () => { if (document.hidden) { leave(); held.clear(); endStick(); } else wasm.resume(); syncSound(); });
  addEventListener('pagehide', leave);
  navigator.storage?.persist?.();
  requestAnimationFrame(frame);
}
start();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
