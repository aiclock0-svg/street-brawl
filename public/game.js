// شارع الفوضى - المتصفح: يرسم اللعبة ويرسل الأزرار للسيرفر
(() => {
'use strict';
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const W = 960, H = 540, LEVEL_W = 4400;
const ui = document.getElementById('ui');
const card = document.getElementById('card');

// ------------------------------------------------------------ مقاس الشاشة
function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  cv.style.width = Math.floor(W * s) + 'px';
  cv.style.height = Math.floor(H * s) + 'px';
}
addEventListener('resize', fit); fit();

// ------------------------------------------------------------ الاتصال
let ws, mySlot = null, joined = false, myName = '';
const snaps = [];
let latest = null;
const INTERP = 80;

function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => { if (myName) send({ t: 'join', name: myName }); };
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.t === 'welcome') { mySlot = m.slot; joined = true; renderUI(true); }
    else if (m.t === 's') {
      const prevPh = latest && latest.ph;
      latest = m;
      snaps.push({ t: performance.now(), d: m });
      if (snaps.length > 40) snaps.shift();
      for (const f of m.fx) handleFx(f);
      if (prevPh !== m.ph || (m.ph === 'lobby' && rosterKey(m) !== lastRoster)) renderUI(true);
    }
  };
  ws.onclose = () => {
    joined = false; mySlot = null;
    card.innerHTML = '<h1>انقطع الاتصال</h1><div class="sub">السيرفر طفى أو النت فصل</div><button onclick="location.reload()">حاول مرة ثانية</button>';
    ui.classList.remove('hidden');
  };
}
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
connect();

// ------------------------------------------------------------ الواجهة (اللوبي)
let lastRoster = '';
function rosterKey(m) { return JSON.stringify(m.roster); }
const CHAR_NAME = ['أبو كيس', 'زعرور'];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const KEYS_HTML = `<table class="keys">
<tr><td><kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> أو <kbd>WASD</kbd></td><td>المشي</td></tr>
<tr><td><kbd>J</kbd> أو <kbd>Z</kbd></td><td>لكمة (3 ورا بعض = ضربة قوية)</td></tr>
<tr><td><kbd>K</kbd> أو <kbd>X</kbd></td><td>ركلة</td></tr>
<tr><td><kbd>Space</kbd></td><td>نط (ولكمة بالهوا = ركلة طايرة)</td></tr>
<tr><td><kbd>L</kbd> أو <kbd>C</kbd></td><td>سحابة الريحة (تبي نص الطاقة)</td></tr>
<tr><td><kbd>V</kbd></td><td>يشخ على اللي قدامه</td></tr>
<tr><td><kbd>B</kbd></td><td>يسوي ككه والعدو اللي يدعس عليها ينزلق</td></tr>
</table>`;

function renderUI(force) {
  const ph = latest ? latest.ph : 'lobby';
  if (!joined) {
    if (card.querySelector('#name')) return;
    ui.classList.remove('hidden');
    card.innerHTML = `<h1>شارع الفوضى</h1>
      <div class="sub">اضرب الشرطة والحراس مع صاحبك أونلاين</div>
      <input id="name" maxlength="14" placeholder="اكتب اسمك" autocomplete="off">
      <button id="joinBtn">ادخل</button>${KEYS_HTML}`;
    const inp = card.querySelector('#name');
    inp.value = localGet('sb_name') || '';
    inp.focus();
    const go = () => {
      myName = inp.value.trim() || 'مجهول';
      localSet('sb_name', myName);
      send({ t: 'join', name: myName });
      unlockAudio();
    };
    card.querySelector('#joinBtn').onclick = go;
    inp.onkeydown = e => { if (e.key === 'Enter') go(); e.stopPropagation(); };
    return;
  }
  if (ph === 'play') { ui.classList.add('hidden'); return; }
  ui.classList.remove('hidden');
  lastRoster = latest ? rosterKey(latest) : '';
  const roster = latest ? latest.roster : [];
  const slotHtml = [0, 1].map(s => {
    const who = roster.find(r => r.s === s);
    return `<div class="slot ${who ? '' : 'empty'}"><b>${CHAR_NAME[s]}</b><div class="who">${who ? esc(who.n) : 'ننتظر لاعب...'}</div></div>`;
  }).join('');
  const isLocal = /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname);
  const share = `<div class="link">${esc(location.href)}</div>
    <div class="hint">${isLocal ? 'هذا رابط جهازك بس. عشان صاحبك يدخل شغّل start-online.bat وارسله رابط trycloudflare' : 'ارسل هذا الرابط لصاحبك'}</div>
    <button class="small" id="copyBtn">نسخ الرابط</button>`;
  let head;
  if (ph === 'win') head = '<h1>فزتوا!</h1><div class="big">الحارس الكبير طاح والشارع صار لكم</div>' + scoresHtml();
  else if (ph === 'over') head = '<h1>انتهت اللعبة</h1><div class="big">الشرطة سيطرت على الشارع</div>' + scoresHtml();
  else head = '<h1>شارع الفوضى</h1><div class="sub">اللوبي</div>';
  const btn = mySlot !== null
    ? `<button id="startBtn">${ph === 'lobby' ? 'ابدأ اللعب' : 'العب مرة ثانية'}</button><div class="hint">أو اضغط Enter. تقدر تبدأ لحالك وصاحبك يدخل بعدين</div>`
    : '<div class="big">اللعبة مليانة، أنت تتفرج</div>';
  card.innerHTML = head + `<div class="slots">${slotHtml}</div>` + btn + share + (ph === 'lobby' ? KEYS_HTML : '');
  const sb = card.querySelector('#startBtn');
  if (sb) sb.onclick = () => { unlockAudio(); send({ t: 'start' }); };
  card.querySelector('#copyBtn').onclick = e => {
    navigator.clipboard && navigator.clipboard.writeText(location.href).then(() => { e.target.textContent = 'انتسخ!'; });
  };
}
function scoresHtml() {
  if (!latest || !latest.p.length) return '';
  return '<div class="sub">' + latest.p.map(p => `${esc(p.n)}: ${p.sc} نقطة`).join(' &nbsp;|&nbsp; ') + '</div>';
}
function localGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localSet(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
renderUI(true);

// ------------------------------------------------------------ الأزرار
const keys = { l: 0, r: 0, u: 0, d: 0 };
const MOVE = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
const ACT = { KeyJ: 'p', KeyZ: 'p', KeyK: 'k', KeyX: 'k', Space: 'j', KeyL: 's', KeyC: 's', KeyV: 'v', KeyB: 'b' };
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (MOVE[e.code]) { e.preventDefault(); if (!keys[MOVE[e.code]]) { keys[MOVE[e.code]] = 1; send({ t: 'in', k: keys }); } }
  else if (ACT[e.code]) { e.preventDefault(); if (!e.repeat) send({ t: 'act', a: ACT[e.code] }); }
  else if (e.code === 'Enter' && joined && mySlot !== null && latest && latest.ph !== 'play') { unlockAudio(); send({ t: 'start' }); }
});
addEventListener('keyup', e => {
  if (MOVE[e.code]) { keys[MOVE[e.code]] = 0; send({ t: 'in', k: keys }); }
});
addEventListener('blur', () => { keys.l = keys.r = keys.u = keys.d = 0; send({ t: 'in', k: keys }); });

// ------------------------------------------------------------ الصوت (مصنوع بالكود)
let AC = null;
function unlockAudio() {
  try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch { AC = null; }
}
function tone(f1, f2, dur, type = 'square', vol = 0.15, delay = 0) {
  if (!AC) return;
  const t = AC.currentTime + delay;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, filt, freq, vol = 0.3, delay = 0) {
  if (!AC) return;
  const t = AC.currentTime + delay;
  const n = Math.floor(AC.sampleRate * dur);
  const b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = AC.createBufferSource(); s.buffer = b;
  const f = AC.createBiquadFilter(); f.type = filt; f.frequency.value = freq;
  const g = AC.createGain(); g.gain.value = vol;
  s.connect(f).connect(g).connect(AC.destination); s.start(t);
}
const SND = {
  hit: h => { noise(h ? 0.16 : 0.09, 'lowpass', h ? 900 : 1600, h ? 0.55 : 0.4); tone(h ? 160 : 220, 50, h ? 0.18 : 0.1, 'square', 0.18); },
  hurt: () => { noise(0.12, 'lowpass', 700, 0.5); tone(300, 90, 0.2, 'sawtooth', 0.12); },
  swing: () => noise(0.09, 'bandpass', 2400, 0.12),
  jump: () => tone(250, 520, 0.12, 'triangle', 0.12),
  thud: () => { noise(0.15, 'lowpass', 300, 0.5); },
  break: () => { noise(0.25, 'highpass', 2500, 0.3); tone(900, 400, 0.2, 'square', 0.08); tone(650, 300, 0.25, 'square', 0.06, 0.05); },
  pick: () => { tone(520, 880, 0.08, 'square', 0.12); tone(880, 1320, 0.12, 'square', 0.12, 0.08); },
  spec: () => { tone(90, 40, 0.6, 'sawtooth', 0.25); noise(0.6, 'lowpass', 500, 0.4); },
  ko: () => { tone(400, 60, 0.5, 'triangle', 0.2); },
  go: () => { [0, 0.12, 0.24].forEach((d, i) => tone(500 + i * 150, 500 + i * 150, 0.1, 'square', 0.12, d)); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.25, 'square', 0.13, i * 0.16)); },
  lose: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.98, 0.3, 'triangle', 0.15, i * 0.22)); },
  pee: () => noise(0.14, 'highpass', 3500, 0.12),
  roar: () => { tone(120, 60, 0.5, 'sawtooth', 0.25); noise(0.4, 'lowpass', 400, 0.3); },
};

// ------------------------------------------------------------ مؤثرات
const parts = [];
let shake = 0;
const HIT_WORDS = ['طاخ!', 'بوم!', 'طق!', 'كرش!', 'دبخ!'];
function handleFx(f) {
  switch (f.k) {
    case 'hit':
      SND.hit(f.h); shake = Math.max(shake, f.h ? 9 : 4);
      burst(f.x, f.y, f.z, f.h ? 12 : 6, ['#fff', '#ffd23f', '#ff8c1a']);
      if (f.h || Math.random() < 0.35) parts.push({ k: 'word', x: f.x, y: f.y, z: f.z + 20, s: HIT_WORDS[(Math.random() * HIT_WORDS.length) | 0], life: 0.7, t: 0, vz: 60 });
      parts.push({ k: 'star', x: f.x, y: f.y, z: f.z, life: 0.18, t: 0, r: f.h ? 34 : 22 });
      break;
    case 'hurt':
      SND.hurt(); shake = Math.max(shake, f.h ? 10 : 5);
      burst(f.x, f.y, f.z, 8, ['#fff', '#ff4d4d']);
      parts.push({ k: 'star', x: f.x, y: f.y, z: f.z, life: 0.18, t: 0, r: 24, c: '#ff5050' });
      break;
    case 'swing': SND.swing(); break;
    case 'jump': SND.jump(); break;
    case 'thud': SND.thud(); dust(f.x, f.y, 8); break;
    case 'break': SND.break(); burst(f.x, f.y, 30, 14, ['#3d7a3a', '#2a5428', '#999', '#c8b56a']); break;
    case 'pick': SND.pick(); parts.push({ k: 'word', x: f.x, y: f.y, z: 40, s: '+' + f.v, life: 1, t: 0, vz: 70, c: '#5dff6a' }); break;
    case 'specstart': break;
    case 'spec':
      SND.spec(); shake = 14;
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 160;
        parts.push({ k: 'cloud', x: f.x, y: f.y, z: 30 + Math.random() * 50, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.45, life: 1 + Math.random() * 0.6, t: 0, r: 18 + Math.random() * 18 });
      }
      for (let i = 0; i < 10; i++) parts.push({ k: 'fly', x: f.x, y: f.y, z: 60, a: Math.random() * 6.28, r: 30 + Math.random() * 120, life: 1.4, t: 0 });
      break;
    case 'pee': {
      SND.pee();
      for (let i = 0; i < 9; i++) parts.push({ k: 'drop', x: f.x + f.f * 22, y: f.y, z: 46, vx: f.f * (150 + i * 14), vz: 120 + Math.random() * 40, vy: 0, life: 0.55, t: 0 });
      break;
    }
    case 'poop': SND.thud(); dust(f.x, f.y, 5); break;
    case 'ko': SND.ko(); dust(f.x, f.y, 12); break;
    case 'respawn': dust(f.x, f.y, 10); break;
    case 'go': SND.go(); break;
    case 'boss': case 'roar': SND.roar(); shake = Math.max(shake, 8); break;
    case 'win': SND.win(); break;
    case 'lose': SND.lose(); break;
  }
}
function burst(x, y, z, n, cols) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 220;
    parts.push({ k: 'spark', x, y, z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp + 80, vy: 0, life: 0.35 + Math.random() * 0.3, t: 0, c: cols[i % cols.length] });
  }
}
function dust(x, y, n) {
  for (let i = 0; i < n; i++) parts.push({ k: 'dust', x: x + (Math.random() - 0.5) * 40, y: y + (Math.random() - 0.5) * 8, z: 4, vx: (Math.random() - 0.5) * 90, vy: 0, life: 0.5 + Math.random() * 0.3, t: 0, r: 8 + Math.random() * 8 });
}
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.t += dt;
    if (p.t >= p.life) { parts.splice(i, 1); continue; }
    if (p.vx) p.x += p.vx * dt;
    if (p.vy) p.y += p.vy * dt;
    if (p.k === 'spark' || p.k === 'drop') { p.vz -= (p.k === 'drop' ? 700 : 900) * dt; p.z = Math.max(0, p.z + p.vz * dt); }
    if (p.k === 'word') p.z += p.vz * dt;
    if (p.k === 'cloud') { p.vx *= 0.96; p.vy *= 0.96; p.z += 12 * dt; }
    if (p.k === 'dust') { p.z += 20 * dt; p.vx *= 0.94; }
    if (p.k === 'fly') p.a += dt * 9;
  }
}

// ------------------------------------------------------------ استيفاء الحالة بين الإرسالات
function lerp(a, b, t) { return a + (b - a) * t; }
function stateAt(rt) {
  if (!snaps.length) return null;
  let a = snaps[0], b = snaps[snaps.length - 1];
  if (rt >= b.t) return b.d;
  if (rt <= a.t) return a.d;
  for (let i = snaps.length - 1; i > 0; i--) {
    if (snaps[i - 1].t <= rt) { a = snaps[i - 1]; b = snaps[i]; break; }
  }
  const k = (rt - a.t) / Math.max(1, b.t - a.t);
  const mix = (la, lb) => {
    const m = new Map(la.map(o => [o.id, o]));
    return lb.map(o => {
      const p = m.get(o.id);
      if (!p) return o;
      return Object.assign({}, o, { x: lerp(p.x, o.x, k), y: lerp(p.y, o.y, k), z: lerp(p.z, o.z, k), tt: o.st === p.st ? lerp(p.tt, o.tt, k) : o.tt });
    });
  };
  return Object.assign({}, b.d, { cam: lerp(a.d.cam, b.d.cam, k), p: mix(a.d.p, b.d.p), e: mix(a.d.e, b.d.e) });
}

// ------------------------------------------------------------ الخلفية
function seeded(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const SKY_BLD = [], SHOPS = [], DECOR = [];
(() => {
  const R = seeded(7);
  for (let x = -100; x < LEVEL_W * 0.35 + W + 200;) { const w = 60 + R() * 90; SKY_BLD.push({ x, w, h: 120 + R() * 150, c: R() }); x += w + 4; }
  const names = ['بقالة الخير', 'مطعم شاورما', 'حلاق الحارة', 'صيدلية', 'مغسلة', 'كوفي', 'أبو سعد للجوالات', 'مخبز', 'خردوات', 'فول وتميس'];
  const cols = ['#c96f4a', '#d9b26f', '#8c6a9c', '#6f9cc9', '#b8b8a8', '#9ca86f', '#c98f8f', '#7fa89a'];
  let i = 0;
  for (let x = -100; x < LEVEL_W + 200;) {
    const w = 200 + R() * 140;
    SHOPS.push({ x, w, h: 170 + R() * 110, c: cols[(R() * cols.length) | 0], name: names[i++ % names.length], awn: R() < 0.6, door: R(), floors: 1 + ((R() * 3) | 0) });
    x += w;
  }
  for (let x = 150; x < LEVEL_W; x += 420) DECOR.push({ k: 'lamp', x });
  for (let x = 560; x < LEVEL_W; x += 900) DECOR.push({ k: 'bench', x });
  for (let x = 760; x < LEVEL_W; x += 1100) DECOR.push({ k: 'hydrant', x });
})();

function drawBackground(cam) {
  const g = ctx.createLinearGradient(0, 0, 0, 300);
  g.addColorStop(0, '#7ec3ea'); g.addColorStop(1, '#f3dfb4');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 300);
  // الشمس والغيوم
  ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(780 - cam * 0.05, 70, 34, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 330 - cam * 0.12) % (W + 300) + W + 300) % (W + 300) - 150, cy = 40 + (i % 3) * 30;
    ctx.beginPath(); ctx.ellipse(cx, cy, 50, 16, 0, 0, 7); ctx.ellipse(cx + 30, cy - 10, 30, 16, 0, 0, 7); ctx.fill();
  }
  // مباني بعيدة
  const fx = cam * 0.35;
  for (const b of SKY_BLD) {
    const x = b.x - fx; if (x > W || x + b.w < 0) continue;
    ctx.fillStyle = b.c < 0.5 ? '#9fb0c2' : '#8ea0b4';
    ctx.fillRect(x, 300 - b.h - 40, b.w, b.h + 40);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    for (let wy = 300 - b.h - 25; wy < 270; wy += 22) for (let wx = x + 8; wx < x + b.w - 10; wx += 18) ctx.fillRect(wx, wy, 8, 10);
  }
  // المحلات
  ctx.lineWidth = 3; ctx.strokeStyle = '#000';
  for (const s of SHOPS) {
    const x = s.x - cam; if (x > W || x + s.w < 0) continue;
    const top = 300 - s.h;
    ctx.fillStyle = s.c; ctx.fillRect(x, top, s.w, s.h); ctx.strokeRect(x, top, s.w, s.h);
    // نوافذ علوية
    ctx.fillStyle = '#3b4a5a';
    for (let f = 0; f < s.floors && top + 20 + f * 50 < 160; f++) for (let wx = x + 20; wx < x + s.w - 40; wx += 55) { ctx.fillRect(wx, top + 18 + f * 50, 30, 30); ctx.strokeRect(wx, top + 18 + f * 50, 30, 30); }
    // اللوحة
    ctx.fillStyle = '#fbf3df'; ctx.fillRect(x + 14, 170, s.w - 28, 30); ctx.strokeRect(x + 14, 170, s.w - 28, 30);
    ctx.fillStyle = '#7a1f1f'; ctx.font = 'bold 18px Tahoma'; ctx.textAlign = 'center'; ctx.direction = 'rtl';
    ctx.fillText(s.name, x + s.w / 2, 192);
    // واجهة زجاج وباب
    ctx.fillStyle = '#5e7f96'; ctx.fillRect(x + 18, 214, s.w - 36, 86); ctx.strokeRect(x + 18, 214, s.w - 36, 86);
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.moveTo(x + 30, 214); ctx.lineTo(x + 60, 214); ctx.lineTo(x + 30, 260); ctx.fill();
    const dx = x + 30 + s.door * (s.w - 100);
    ctx.fillStyle = '#4a3324'; ctx.fillRect(dx, 230, 44, 70); ctx.strokeRect(dx, 230, 44, 70);
    if (s.awn) {
      for (let ax = x + 10, i = 0; ax < x + s.w - 10; ax += 24, i++) {
        ctx.fillStyle = i % 2 ? '#fff' : '#d23c3c';
        ctx.beginPath(); ctx.moveTo(ax, 204); ctx.lineTo(ax + 24, 204); ctx.lineTo(ax + 24, 218); ctx.quadraticCurveTo(ax + 12, 228, ax, 218); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  }
  // الرصيف
  ctx.fillStyle = '#c9c2b4'; ctx.fillRect(0, 300, W, 45);
  ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 2;
  for (let x = -((cam) % 60); x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 300); ctx.lineTo(x - 12, 345); ctx.stroke(); }
  ctx.fillStyle = '#8f887a'; ctx.fillRect(0, 343, W, 8);
  // الشارع
  ctx.fillStyle = '#5a5a5e'; ctx.fillRect(0, 351, W, H - 351);
  ctx.fillStyle = 'rgba(0,0,0,.08)';
  for (let i = 0; i < 40; i++) { const x = ((i * 137 - cam) % W + W) % W, y = 360 + (i * 53) % 170; ctx.fillRect(x, y, 6, 3); }
  ctx.fillStyle = '#e8d36a';
  for (let x = -(cam % 120); x < W; x += 120) ctx.fillRect(x, 448, 60, 7);
  // ديكور
  for (const d of DECOR) {
    const x = d.x - cam; if (x < -80 || x > W + 80) continue;
    ctx.lineWidth = 3; ctx.strokeStyle = '#000';
    if (d.k === 'lamp') {
      ctx.fillStyle = '#3d4450'; ctx.fillRect(x - 4, 150, 8, 170); ctx.strokeRect(x - 4, 150, 8, 170);
      ctx.beginPath(); ctx.moveTo(x, 152); ctx.quadraticCurveTo(x + 10, 130, x + 34, 136); ctx.stroke();
      ctx.fillStyle = '#ffe9a0'; ctx.beginPath(); ctx.ellipse(x + 36, 142, 12, 7, 0, 0, 7); ctx.fill(); ctx.stroke();
    } else if (d.k === 'bench') {
      ctx.fillStyle = '#8a5a2b';
      ctx.fillRect(x - 50, 280, 100, 10); ctx.strokeRect(x - 50, 280, 100, 10);
      ctx.fillRect(x - 50, 262, 100, 9); ctx.strokeRect(x - 50, 262, 100, 9);
      ctx.fillStyle = '#333'; ctx.fillRect(x - 44, 290, 6, 22); ctx.fillRect(x + 38, 290, 6, 22);
    } else if (d.k === 'hydrant') {
      ctx.fillStyle = '#d13a2a';
      ctx.fillRect(x - 9, 290, 18, 26); ctx.strokeRect(x - 9, 290, 18, 26);
      ctx.beginPath(); ctx.arc(x, 290, 9, Math.PI, 0); ctx.fill(); ctx.stroke();
      ctx.fillRect(x - 15, 296, 30, 7); ctx.strokeRect(x - 15, 296, 30, 7);
    }
  }
}

// ------------------------------------------------------------ رسم الشخصيات
const LOOKS = {
  kees:   { skin: '#e3a874', shirt: '#4f7a34', pants: '#6d6a66', shoe: '#4a3020', hat: 'beanie', hatC: '#c0392b', beard: '#5b3a1e', belly: 1.15, patches: true, bare: false },
  zaroor: { skin: '#f1c9a5', shirt: '#b8874f', pants: '#2f5d9e', shoe: '#2a2a2a', bald: true, beard: '#e0752d', bigBeard: true, belly: 1.3, box: true, brows: '#e0752d' },
  cop:    { skin: '#d9a17a', shirt: '#2c4f8c', pants: '#1d2b45', shoe: '#111', hat: 'cap', hatC: '#1d2b45', baton: true, mustache: '#3a2412', belt: '#111' },
  jogger: { skin: '#c98a5e', shirt: '#e75480', pants: '#e75480', shoe: '#f4f4f4', hair: '#2b1a0f', band: '#fff', slim: true },
  guard:  { skin: '#b57b52', shirt: '#1d1d1d', pants: '#1d1d1d', shoe: '#000', bald: true, glasses: true, tie: '#b01818', broad: true },
  boss:   { skin: '#d08f62', shirt: '#7a5a2b', pants: '#4a3818', shoe: '#1a1a1a', hat: 'cap', hatC: '#4a3818', mustache: '#1a1a1a', belly: 1.45, baton: true, belt: '#222', brows: '#1a1a1a' },
};
const SCALE = { kees: 1, zaroor: 1, cop: 1, jogger: 0.95, guard: 1.12, boss: 1.6 };

function pose(st, tt, moving, t, combo) {
  const P = { lf: 0.08, lb: -0.08, af: 0.15, ab: -0.12, lean: 0, rot: 0, bob: 0, flip: false };
  const k = v => Math.min(1, tt / v);
  switch (st) {
    case 'idle': P.af = 0.2 + Math.sin(t * 3) * 0.06; P.ab = -0.15; P.bob = Math.sin(t * 3) * 1.2; break;
    case 'walk': case 'enter': {
      const s = Math.sin(t * 11); P.lf = s * 0.55; P.lb = -s * 0.55; P.af = -s * 0.5; P.ab = s * 0.5; P.bob = -Math.abs(s) * 3; break;
    }
    case 'punch':
      if (combo === 3) { const a = tt < 0.12 ? k(0.12) : Math.max(0, 1 - (tt - 0.25) / 0.17); P.af = 0.3 + a * 2.5; P.lean = -0.15 * a; P.lf = 0.35; P.lb = -0.3; P.bob = -a * 6; }
      else { const a = tt < 0.07 ? k(0.07) : Math.max(0, 1 - (tt - 0.14) / 0.1); P.af = 0.2 + a * 1.4; P.ab = -0.4; P.lean = 0.14 * a; P.lf = 0.3; P.lb = -0.3; }
      break;
    case 'kick': { const a = tt < 0.13 ? k(0.13) : Math.max(0, 1 - (tt - 0.24) / 0.16); P.lf = 0.1 + a * 1.45; P.lb = -0.15; P.lean = -0.28 * a; P.af = -0.6; P.ab = 0.7; break; }
    case 'jump': P.lf = 0.7; P.lb = -0.25; P.af = 2.5; P.ab = 2.2; break;
    case 'jumpkick': P.lf = 1.45; P.lb = -0.6; P.af = -0.9; P.ab = 1.0; P.lean = -0.25; break;
    case 'pee': P.lf = 0.45; P.lb = -0.45; P.af = 0.5; P.ab = 0.35; P.lean = -0.12; P.bob = Math.sin(t * 40) * 0.8; break;
    case 'poop': P.lf = 1.0; P.lb = -1.0; P.af = 0.4; P.ab = -0.3; P.bob = 12; P.lean = 0.1; break;
    case 'hurt': P.lean = -0.35; P.af = -0.6; P.ab = -0.9; P.lf = 0.2; P.lb = -0.25; break;
    case 'down': case 'dead': P.rot = -Math.PI / 2 * Math.min(1, tt * 5); P.af = 2.6; P.ab = 2.2; P.lf = 0.3; P.lb = -0.1; break;
    case 'getup': P.rot = -Math.PI / 2 * (1 - k(0.4)); P.af = 1; P.lf = 0.6; break;
    case 'windup': case 'chargeup': P.af = -1.3 - Math.sin(tt * 30) * 0.1; P.ab = 0.4; P.lean = -0.18; P.lf = 0.3; P.lb = -0.3; break;
    case 'attack': { const a = tt < 0.08 ? k(0.08) : Math.max(0, 1 - (tt - 0.15) / 0.15); P.af = 0.2 + a * 1.4; P.lean = 0.2 * a; P.lf = 0.35; P.lb = -0.3; break; }
    case 'charge': { const s = Math.sin(t * 22); P.lf = s * 0.8; P.lb = -s * 0.8; P.af = 1.3; P.ab = 1.1; P.lean = 0.4; break; }
    case 'special': P.af = 1.65; P.ab = -1.65; P.lf = 0.4; P.lb = -0.4; P.flip = Math.sin(tt * 34) > 0; P.bob = -6; break;
  }
  if (!moving && st === 'walk') { P.lf = 0.08; P.lb = -0.08; P.af = 0.2; P.ab = -0.15; P.bob = 0; }
  return P;
}

function limb(x, y, a, len, w, col) {
  const ex = x + Math.sin(a) * len, ey = y + Math.cos(a) * len;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#000'; ctx.lineWidth = w + 5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
  return [ex, ey];
}
function circ(x, y, r, fill, lw = 3) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = '#000'; ctx.stroke(); }
function ell(x, y, rx, ry, fill, lw = 3) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = '#000'; ctx.stroke(); } }

function drawPerson(sx, sy, kind, e, t) {
  const L = LOOKS[kind], s = SCALE[kind];
  const P = pose(e.st, e.tt, e.mv !== 0, t + e.id, e.cb);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale((P.flip ? -e.f : e.f) * s, s);
  if (P.rot) { ctx.translate(0, -8); ctx.rotate(P.rot); }
  ctx.translate(0, P.bob);
  const hipY = -42, legLen = L.slim ? 42 : 40;
  const lw = L.broad ? 13 : L.slim ? 9 : 11;
  // الرجل الخلفية والذراع الخلفية
  const back = limb(-3, hipY, P.lb, legLen, lw, shade(L.pants));
  ell(back[0] + 5, back[1] + 1, 10, 5, L.shoe);
  ctx.save(); ctx.translate(0, hipY); ctx.rotate(P.lean); ctx.translate(0, -hipY);
  const sh = [-4, -82];
  const ab = limb(sh[0], sh[1], P.ab, 32, lw - 2, shade(L.shirt));
  circ(ab[0], ab[1], 6, shade(L.skin), 2.5);
  ctx.restore();
  // الرجل الأمامية
  const fr = limb(3, hipY, P.lf, legLen, lw, L.pants);
  ell(fr[0] + 5, fr[1] + 1, 10, 5, L.shoe);
  // الجسم
  ctx.save(); ctx.translate(0, hipY); ctx.rotate(P.lean); ctx.translate(0, -hipY);
  const bw = (L.broad ? 21 : L.slim ? 14 : 17) * (L.belly || 1);
  ell(2 + ((L.belly || 1) - 1) * 14, -63, bw, 27, L.shirt);
  if (L.belly > 1.2 && !L.box) ell(6 + (L.belly - 1) * 18, -52, 11 * L.belly, 11, L.skin, 2.5); // كرش طالع
  if (L.patches) {
    ctx.fillStyle = '#7a5a2b'; ctx.fillRect(-6, -74, 9, 8); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.strokeRect(-6, -74, 9, 8);
    ctx.fillStyle = '#9b2d2d'; ctx.fillRect(8, -58, 8, 9); ctx.strokeRect(8, -58, 8, 9);
    ctx.strokeStyle = '#2d4a1e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-14, -40); ctx.lineTo(-9, -46); ctx.lineTo(-4, -39); ctx.lineTo(1, -46); ctx.lineTo(6, -39); ctx.stroke();
  }
  if (L.box) {
    ctx.fillStyle = '#c99a5b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
    ctx.fillRect(-18, -86, 44, 46); ctx.strokeRect(-18, -86, 44, 46);
    ctx.strokeStyle = '#8c6a3a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(4, -86); ctx.lineTo(4, -40); ctx.stroke();
    ctx.fillStyle = '#5a3d1c'; ctx.font = 'bold 9px Tahoma'; ctx.textAlign = 'center'; ctx.fillText('↑↑', 15, -60);
  }
  if (L.tie) { ctx.fillStyle = L.tie; ctx.beginPath(); ctx.moveTo(4, -86); ctx.lineTo(9, -86); ctx.lineTo(10, -58); ctx.lineTo(6, -52); ctx.lineTo(2, -58); ctx.closePath(); ctx.fill(); }
  if (L.belt) { ctx.fillStyle = L.belt; ctx.fillRect(-14, -46, 34, 6); ctx.fillStyle = '#d4b040'; ctx.fillRect(6, -46, 6, 6); }
  if (kind === 'cop' || kind === 'boss') { ctx.fillStyle = '#e8c840'; ctx.beginPath(); ctx.arc(10, -76, 4, 0, 7); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke(); }
  // الراس
  const hx = 3, hy = -103;
  if (L.hair) ell(hx - 7, hy - 2, 13, 14, L.hair);
  circ(hx, hy, 16, L.skin);
  ell(hx + 16, hy + 3, 4.5, 4, L.skin, 2.5); // الخشم
  // العين
  if (L.glasses) { ctx.fillStyle = '#111'; ctx.fillRect(hx + 3, hy - 7, 14, 7); ctx.fillRect(hx - 6, hy - 6, 10, 2); }
  else {
    const hurt = e.st === 'hurt' || e.st === 'down' || e.st === 'dead';
    if (hurt) { ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx + 5, hy - 8); ctx.lineTo(hx + 12, hy - 2); ctx.moveTo(hx + 12, hy - 8); ctx.lineTo(hx + 5, hy - 2); ctx.stroke(); }
    else { ell(hx + 8, hy - 5, 4.5, 5, '#fff', 1.5); circ(hx + 10, hy - 5, 2, '#000', 0); }
    if (L.brows) { ctx.strokeStyle = L.brows; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(hx + 3, hy - 13); ctx.lineTo(hx + 13, hy - 10); ctx.stroke(); }
  }
  // اللحية والشنب
  if (L.beard) {
    ctx.fillStyle = L.beard; ctx.strokeStyle = '#000'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (L.bigBeard) { ctx.moveTo(hx - 10, hy + 2); ctx.quadraticCurveTo(hx - 4, hy + 34, hx + 8, hy + 30); ctx.lineTo(hx + 12, hy + 22); ctx.lineTo(hx + 18, hy + 22); ctx.quadraticCurveTo(hx + 20, hy + 10, hx + 12, hy + 8); }
    else { ctx.moveTo(hx - 12, hy); ctx.lineTo(hx - 8, hy + 20); ctx.lineTo(hx - 2, hy + 15); ctx.lineTo(hx + 3, hy + 23); ctx.lineTo(hx + 8, hy + 16); ctx.lineTo(hx + 13, hy + 19); ctx.lineTo(hx + 15, hy + 8); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (L.mustache) { ctx.fillStyle = L.mustache; ctx.beginPath(); ctx.ellipse(hx + 12, hy + 9, 8, 3.5, -0.1, 0, 7); ctx.fill(); }
  else if (!L.beard) { ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx + 7, hy + 9); ctx.lineTo(hx + 13, hy + 9); ctx.stroke(); }
  // الراس من فوق
  if (L.hat === 'beanie') {
    ctx.fillStyle = L.hatC; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(hx, hy - 4, 17, Math.PI * 1.05, Math.PI * 1.95); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillRect(hx - 18, hy - 9, 36, 7); ctx.strokeRect(hx - 18, hy - 9, 36, 7);
    circ(hx - 4, hy - 22, 5, '#f0e0d0', 2);
  } else if (L.hat === 'cap') {
    ctx.fillStyle = L.hatC; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(hx, hy - 5, 16, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx + 10, hy - 6); ctx.lineTo(hx + 27, hy - 4); ctx.lineTo(hx + 10, hy - 1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e8c840'; ctx.fillRect(hx + 2, hy - 15, 6, 5);
  }
  if (L.band) { ctx.fillStyle = L.band; ctx.fillRect(hx - 15, hy - 12, 31, 5); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.strokeRect(hx - 15, hy - 12, 31, 5); }
  if (L.bald) { ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.ellipse(hx - 3, hy - 10, 5, 3, -0.5, 0, 7); ctx.fill(); }
  // الذراع الأمامية
  const af = limb(sh[0] + 6, sh[1], P.af, 32, lw - 2, L.shirt);
  if (L.baton) {
    ctx.lineCap = 'round'; ctx.strokeStyle = '#000'; ctx.lineWidth = 7;
    const bx = af[0] + Math.sin(P.af) * 30, by = af[1] + Math.cos(P.af) * 30;
    ctx.beginPath(); ctx.moveTo(af[0], af[1]); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = '#444'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(af[0], af[1]); ctx.lineTo(bx, by); ctx.stroke();
  }
  circ(af[0], af[1], 6.5, L.skin, 2.5);
  ctx.restore();
  ctx.restore();
}
function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = v => Math.max(0, Math.floor(v * 0.78));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function drawCan(x, y, broken) {
  ctx.save(); ctx.translate(x, y);
  ctx.lineWidth = 3; ctx.strokeStyle = '#000';
  if (!broken) {
    ctx.fillStyle = '#3d7a3a'; ctx.beginPath(); ctx.moveTo(-18, -52); ctx.lineTo(18, -52); ctx.lineTo(15, 0); ctx.lineTo(-15, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#2a5428'; ctx.lineWidth = 2;
    for (let i = -8; i <= 8; i += 8) { ctx.beginPath(); ctx.moveTo(i, -46); ctx.lineTo(i * 0.9, -5); ctx.stroke(); }
    ctx.fillStyle = '#2f612d'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
    ctx.fillRect(-21, -58, 42, 7); ctx.strokeRect(-21, -58, 42, 7);
    ctx.fillRect(-5, -63, 10, 5); ctx.strokeRect(-5, -63, 10, 5);
  } else {
    ctx.rotate(-1.35);
    ctx.fillStyle = '#3d7a3a'; ctx.beginPath(); ctx.moveTo(-18, -52); ctx.lineTo(18, -52); ctx.lineTo(15, 0); ctx.lineTo(-15, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.ellipse(0, -52, 17, 5, 0, 0, 7); ctx.fill();
    ctx.rotate(1.35);
    ctx.fillStyle = '#c8b56a'; ctx.fillRect(-60, -6, 10, 6); ctx.fillStyle = '#ddd'; ctx.fillRect(-70, -4, 8, 5);
  }
  ctx.restore();
}

function drawPoop(x, y, t) {
  ctx.save(); ctx.translate(x, y);
  ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.fillStyle = '#7a4a22';
  ctx.beginPath(); ctx.ellipse(0, -4, 20, 8, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, -13, 14, 7, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, -21, 8, 6, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-3, -14, 2, 0, 7); ctx.arc(4, -14, 2, 0, 7); ctx.fill();
  ctx.fillStyle = '#000'; ctx.fillRect(-3, -14, 1.5, 1.5); ctx.fillRect(4, -14, 1.5, 1.5);
  ctx.strokeStyle = 'rgba(140,200,60,.7)'; ctx.lineWidth = 2;
  for (let i = -1; i <= 1; i++) { const w = Math.sin(t * 4 + i) * 3; ctx.beginPath(); ctx.moveTo(i * 10, -26); ctx.quadraticCurveTo(i * 10 + w, -34, i * 10 - w, -42); ctx.stroke(); }
  ctx.restore();
}

function drawItem(it, t) {
  const bob = Math.sin(t * 5 + it.id) * 3;
  ctx.save(); ctx.translate(it.x - camDraw, it.y - 10 + bob);
  ctx.lineWidth = 3; ctx.strokeStyle = '#000';
  if (it.k === 'chicken') {
    ctx.fillStyle = '#f2f0e8'; ctx.fillRect(4, -4, 16, 6); ctx.strokeRect(4, -4, 16, 6);
    circ(22, -5, 4, '#f2f0e8', 2); circ(22, 1, 4, '#f2f0e8', 2);
    ell(-6, -1, 15, 11, '#c9752a');
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.ellipse(-10, -5, 5, 3, -0.4, 0, 7); ctx.fill();
  } else {
    ell(0, 0, 20, 9, '#e0a650');
    ctx.strokeStyle = '#8a5a20'; ctx.lineWidth = 2;
    for (let i = -10; i <= 10; i += 7) { ctx.beginPath(); ctx.moveTo(i - 3, -6); ctx.lineTo(i + 3, 4); ctx.stroke(); }
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,160,.6)';
  if (Math.sin(t * 8 + it.id) > 0.6) { ctx.beginPath(); ctx.arc(it.x - camDraw + 18, it.y - 30 + bob, 3, 0, 7); ctx.fill(); }
}

function shadow(x, y, z, s) {
  const k = Math.max(0.35, 1 - z / 300);
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.beginPath(); ctx.ellipse(x, y + 2, 26 * s * k, 7 * s * k, 0, 0, 7); ctx.fill();
}

// ------------------------------------------------------------ الواجهة داخل اللعبة
const PCOL = ['#ffcc33', '#ff8a3d'];
function drawHUD(S, t) {
  for (const p of S.p) {
    const x0 = p.sl === 0 ? 16 : W - 306;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; roundRect(x0, 10, 290, 74, 12); ctx.fill();
    // صورة الشخصية
    ctx.save(); ctx.beginPath(); ctx.arc(x0 + 38, 47, 28, 0, 7); ctx.fillStyle = '#3a3a48'; ctx.fill(); ctx.clip();
    ctx.translate(x0 + 34, 47); ctx.scale(1.35, 1.35);
    drawPerson(0, 98, p.ch, { st: 'idle', tt: 0, f: 1, id: 0, mv: 0 }, 0);
    ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = PCOL[p.sl]; ctx.beginPath(); ctx.arc(x0 + 38, 47, 28, 0, 7); ctx.stroke();
    ctx.textAlign = 'left'; ctx.direction = 'ltr';
    ctx.font = 'bold 16px Tahoma'; ctx.fillStyle = PCOL[p.sl];
    ctx.direction = 'rtl'; ctx.textAlign = 'right';
    ctx.fillText(p.n + (p.sl === mySlot ? ' (أنت)' : ''), x0 + 280, 30);
    ctx.direction = 'ltr'; ctx.textAlign = 'left';
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px Tahoma'; ctx.fillText(String(p.sc).padStart(5, '0'), x0 + 74, 30);
    bar(x0 + 74, 38, 200, 14, p.hp / 100, p.hp > 30 ? '#4cd964' : (Math.sin(t * 12) > 0 ? '#ff3b30' : '#a01010'));
    bar(x0 + 74, 56, 140, 8, p.en / 100, p.en >= 50 ? (Math.sin(t * 10) > 0 ? '#7dff5a' : '#3fd0ff') : '#3f9bd0');
    for (let i = 0; i < 3; i++) heart(x0 + 226 + i * 18, 61, i < p.lv ? '#ff4d6d' : '#444');
    if (p.st === 'dead') {
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px Tahoma'; ctx.direction = 'rtl'; ctx.textAlign = 'center';
      ctx.fillText(p.lv > 0 ? `يرجع بعد ${Math.ceil(p.rs)}` : 'خلصت أرواحه', x0 + 145, 80);
      ctx.direction = 'ltr';
    }
  }
  // شريط الزعيم
  const boss = S.e.find(e => e.ty === 'boss' && e.st !== 'dead');
  if (boss) {
    ctx.fillStyle = 'rgba(0,0,0,.6)'; roundRect(W / 2 - 230, H - 46, 460, 36, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 15px Tahoma'; ctx.direction = 'rtl'; ctx.textAlign = 'right';
    ctx.fillText('الحارس الكبير', W / 2 + 220, H - 23); ctx.direction = 'ltr';
    bar(W / 2 - 220, H - 35, 320, 14, boss.hp / boss.mh, '#e03030');
  }
  // تقدم المرحلة
  ctx.fillStyle = 'rgba(0,0,0,.45)'; roundRect(W / 2 - 80, 12, 160, 14, 7); ctx.fill();
  ctx.fillStyle = '#ffcc33'; roundRect(W / 2 - 78, 14, 156 * Math.min(1, S.cam / (LEVEL_W - W)), 10, 5); ctx.fill();
  // رسائل
  if (S.msg) bigText(S.msg, H / 2 - 90, 44);
  if (S.go && Math.sin(t * 7) > -0.2) {
    ctx.save(); ctx.translate(W - 120, 230);
    ctx.fillStyle = '#ffcc33'; ctx.strokeStyle = '#000'; ctx.lineWidth = 5;
    ctx.font = 'bold 40px Tahoma'; ctx.textAlign = 'center'; ctx.direction = 'rtl';
    ctx.strokeText('يلا!', 0, 0); ctx.fillText('يلا!', 0, 0);
    ctx.beginPath(); ctx.moveTo(-40, 20); ctx.lineTo(30, 20); ctx.lineTo(30, 8); ctx.lineTo(60, 32); ctx.lineTo(30, 56); ctx.lineTo(30, 44); ctx.lineTo(-40, 44); ctx.closePath();
    ctx.fill(); ctx.stroke(); ctx.restore();
  }
  if (mySlot === null && joined) { ctx.fillStyle = '#fff'; ctx.font = '14px Tahoma'; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.fillText('أنت تتفرج', W / 2, H - 60); }
}
function bigText(s, y, size) {
  ctx.save(); ctx.font = `bold ${size}px Tahoma`; ctx.textAlign = 'center'; ctx.direction = 'rtl';
  ctx.lineWidth = 7; ctx.strokeStyle = '#000'; ctx.strokeText(s, W / 2, y);
  ctx.fillStyle = '#ffcc33'; ctx.fillText(s, W / 2, y); ctx.restore();
}
function bar(x, y, w, h, v, col) {
  ctx.fillStyle = '#222'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = col; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, v)), h);
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, v)), h / 3);
  ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
}
function heart(x, y, c) {
  ctx.fillStyle = c; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x, y + 5); ctx.bezierCurveTo(x - 9, y - 2, x - 5, y - 9, x, y - 4); ctx.bezierCurveTo(x + 5, y - 9, x + 9, y - 2, x, y + 5); ctx.fill(); ctx.stroke();
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

// ------------------------------------------------------------ الحلقة الرئيسية
let camDraw = 0, lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  const t = now / 1000;
  updateParts(dt);
  const S = stateAt(now - INTERP);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake = Math.max(0, shake - dt * 40); }
  if (!S || S.ph === 'lobby') {
    camDraw = (t * 40) % (LEVEL_W - W);
    drawBackground(camDraw);
    drawPerson(380, 470, 'kees', { st: 'walk', tt: 0, f: 1, id: 1, mv: 1 }, t);
    drawPerson(560, 480, 'zaroor', { st: 'idle', tt: 0, f: -1, id: 2, mv: 0 }, t);
    requestAnimationFrame(frame); return;
  }
  camDraw = S.cam;
  drawBackground(camDraw);

  // ترتيب العمق: كل شي حسب y
  const list = [];
  for (const o of S.o) list.push({ y: o.y, d: () => drawCan(o.x - camDraw, o.y, o.b) });
  for (const it of S.it) list.push({ y: it.y - 1, d: () => drawItem(it, t) });
  for (const h of (S.hz || [])) list.push({ y: h.y - 1, d: () => drawPoop(h.x - camDraw, h.y, t) });
  for (const e of S.e) list.push({ y: e.y, d: () => drawEnemy(e, t) });
  for (const p of S.p) if (!(p.st === 'dead' && p.lv <= 0 && p.tt > 2)) list.push({ y: p.y, d: () => drawPlayer(p, t) });
  for (const pa of parts) if (pa.k === 'dust') list.push({ y: pa.y, d: () => drawPart(pa) });
  list.sort((a, b) => a.y - b.y);
  for (const it of list) it.d();
  for (const pa of parts) if (pa.k !== 'dust') drawPart(pa);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawHUD(S, t);
  requestAnimationFrame(frame);
}

function drawPlayer(p, t) {
  const x = p.x - camDraw;
  shadow(x, p.y, p.z, 1);
  ctx.save();
  if (p.inv && Math.sin(t * 40) > 0) ctx.globalAlpha = 0.45;
  if (p.st === 'dead') ctx.globalAlpha = 0.5;
  drawPerson(x, p.y - p.z, p.ch, p, t);
  ctx.restore();
  // سهم فوق اللاعب
  ctx.fillStyle = PCOL[p.sl]; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
  const ty = p.y - p.z - 140 + Math.sin(t * 5) * 3;
  ctx.font = 'bold 13px Tahoma'; ctx.textAlign = 'center'; ctx.direction = 'rtl';
  ctx.strokeText(p.n, x, ty - 10); ctx.fillText(p.n, x, ty - 10);
  ctx.beginPath(); ctx.moveTo(x - 7, ty - 4); ctx.lineTo(x + 7, ty - 4); ctx.lineTo(x, ty + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (p.st === 'special' || p.en >= 100) {
    ctx.strokeStyle = `rgba(120,255,90,${0.4 + Math.sin(t * 10) * 0.3})`; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(x, p.y, 40, 12, 0, 0, 7); ctx.stroke();
  }
}

function drawEnemy(e, t) {
  const x = e.x - camDraw;
  if (x < -150 || x > W + 150) return;
  const s = SCALE[e.ty];
  shadow(x, e.y, e.z, s);
  ctx.save();
  if (e.st === 'dead') { ctx.globalAlpha = Math.max(0, 1 - e.tt / 1.3) * (Math.sin(t * 30) > 0 ? 1 : 0.4); }
  drawPerson(x, e.y - e.z, e.ty, e, t);
  ctx.restore();
  if ((e.st === 'windup' || e.st === 'chargeup') && Math.sin(t * 25) > 0) {
    ctx.fillStyle = '#ff3b30'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.font = 'bold 26px Tahoma'; ctx.textAlign = 'center';
    const yy = e.y - e.z - 125 * s; ctx.strokeText('!', x, yy); ctx.fillText('!', x, yy);
  }
  if (e.sh && e.ty !== 'boss' && e.st !== 'dead') bar(x - 25, e.y - e.z - 128 * s, 50, 6, e.hp / e.mh, '#ff5050');
}

function drawPart(p) {
  const x = p.x - camDraw, y = p.y - p.z, a = 1 - p.t / p.life;
  ctx.save();
  switch (p.k) {
    case 'spark': ctx.fillStyle = p.c; ctx.globalAlpha = a; ctx.fillRect(x - 3, y - 3, 6, 6); break;
    case 'drop': ctx.fillStyle = '#f5e642'; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill(); break;
    case 'star': {
      const r = p.r * (0.6 + (p.t / p.life) * 0.6);
      ctx.fillStyle = p.c || '#fff6a0'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.globalAlpha = a;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) { const ang = i / 16 * Math.PI * 2, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); }
      ctx.closePath(); ctx.fill(); ctx.stroke(); break;
    }
    case 'word':
      ctx.globalAlpha = Math.min(1, a * 2); ctx.font = 'bold 26px Tahoma'; ctx.textAlign = 'center'; ctx.direction = 'rtl';
      ctx.lineWidth = 5; ctx.strokeStyle = '#000'; ctx.strokeText(p.s, x, y); ctx.fillStyle = p.c || '#ffe14d'; ctx.fillText(p.s, x, y); break;
    case 'dust': ctx.globalAlpha = a * 0.6; ctx.fillStyle = '#d8d0c0'; ctx.beginPath(); ctx.arc(x, y, p.r * (1.5 - a * 0.5), 0, 7); ctx.fill(); break;
    case 'cloud': ctx.globalAlpha = a * 0.7; ctx.fillStyle = '#8fbf3a'; ctx.beginPath(); ctx.arc(x, y, p.r * (1.6 - a * 0.6), 0, 7); ctx.fill(); break;
    case 'fly': {
      ctx.globalAlpha = a; const fx = x + Math.cos(p.a) * p.r * 0.6, fy = y - 20 + Math.sin(p.a * 1.3) * p.r * 0.3;
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(fx, fy, 3, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.ellipse(fx - 2, fy - 3, 3, 2, 0, 0, 7); ctx.fill(); break;
    }
  }
  ctx.restore();
}

requestAnimationFrame(frame);
})();
