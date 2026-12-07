// شارع الفوضى - سيرفر اللعبة
// السيرفر هو اللي يحسب كل شي (الحركة والضرب والأعداء)، والمتصفح يرسم بس.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const PUB = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(req.url.split('?')[0]); } catch { p = '/'; }
  if (p === '/') p = '/index.html';
  const f = path.normalize(path.join(PUB, p));
  if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------------------------------------------------------------- ثوابت اللعبة
const DT = 1 / 60;
const VIEW_W = 960;
const LEVEL_W = 4400;
const YMIN = 335, YMAX = 520;
const GRAV = 1900;
const CHARS = ['kees', 'zaroor'];

const ETYPES = {
  jogger: { hp: 28, spd: 165, dmg: 5, range: 50, cd: 0.9, wind: 0.28, score: 80 },
  cop:    { hp: 45, spd: 105, dmg: 7, range: 60, cd: 1.3, wind: 0.35, score: 100 },
  guard:  { hp: 80, spd: 82, dmg: 12, range: 64, cd: 1.6, wind: 0.45, score: 150 },
  boss:   { hp: 420, spd: 95, dmg: 16, range: 88, cd: 1.15, wind: 0.5, score: 1000 },
};

const ZONES = [
  { cam: 380,  name: 'الحارة',        waves: [['jogger', 'cop'], ['cop', 'cop', 'jogger']] },
  { cam: 1300, name: 'السوق',         waves: [['cop', 'guard', 'jogger'], ['jogger', 'jogger', 'cop', 'cop']] },
  { cam: 2300, name: 'الموقف',        waves: [['guard', 'guard', 'cop'], ['cop', 'jogger', 'guard', 'jogger']] },
  { cam: LEVEL_W - VIEW_W, name: 'الحارس الكبير', waves: [['cop', 'cop', 'jogger'], ['boss', 'jogger']] },
];

const PROP_X = [300, 880, 1480, 2050, 2650, 3150, 3700];

// ---------------------------------------------------------------- حالة اللعبة
let G = { ph: 'lobby', camX: 0, enemies: [], props: [], items: [], hazards: [], zi: 0, zoneActive: false, waveI: 0, waveT: 0, go: false, msg: '', msgT: 0 };
const players = [null, null];          // حسب الخانة 0 و 1
const clients = new Map();             // ws -> client
let nextId = 1;
let fx = [];

function rnd(a, b) { return a + Math.random() * (b - a); }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function makePlayer(slot, name) {
  return {
    id: nextId++, slot, name, ch: CHARS[slot],
    x: G.camX + 140 + slot * 60, y: 410 + slot * 50, z: 0, vx: 0, vz: 0, f: 1,
    st: 'idle', stT: 0, hp: 100, lives: 3, en: 0, inv: 1.5,
    combo: 0, comboT: 0, done: false, jk: false, respT: 0, score: 0,
    cdPee: 0, cdPoop: 0, tick: 0,
  };
}

function newGame() {
  G = {
    ph: 'play', camX: 0, enemies: [], items: [], hazards: [], zi: 0, zoneActive: false,
    waveI: 0, waveT: 0, go: false, msg: 'يلا نبدأ! اضرب كل اللي يجيك', msgT: 3,
    props: PROP_X.map(x => ({ id: nextId++, kind: 'can', x, y: rnd(345, 380), broken: false })),
  };
  for (const c of clients.values()) {
    if (c.slot !== null) { const p = makePlayer(c.slot, c.name); players[c.slot] = p; }
  }
}

function backToLobby() {
  G = { ph: 'lobby', camX: 0, enemies: [], props: [], items: [], hazards: [], zi: 0, zoneActive: false, waveI: 0, waveT: 0, go: false, msg: '', msgT: 0 };
  players[0] = players[1] = null;
}

function activePlayers() { return players.filter(Boolean); }
function alivePlayers() { return players.filter(p => p && p.st !== 'dead'); }

function spawnEnemy(type, side) {
  const d = ETYPES[type];
  const mult = activePlayers().length > 1 ? 1.25 : 1;
  const e = {
    id: nextId++, type, x: side < 0 ? G.camX - 70 : G.camX + VIEW_W + 70, y: rnd(YMIN + 10, YMAX - 10), z: 0,
    vx: 0, vz: 0, f: side < 0 ? 1 : -1, st: 'walk', stT: 0, hp: Math.round(d.hp * mult), maxHp: Math.round(d.hp * mult),
    cd: rnd(0.6, 1.6), hitT: 0, mode: 'go', modeT: rnd(2, 4), yoff: rnd(-60, 60), lie: 0, lastHitBy: null, hitSet: null,
  };
  G.enemies.push(e);
}

function spawnWave() {
  const z = ZONES[G.zi];
  const list = z.waves[G.waveI].slice();
  if (activePlayers().length > 1 && !list.includes('boss')) list.push('cop');
  list.forEach((t, i) => spawnEnemy(t, t === 'boss' ? 1 : (i % 2 === 0 ? 1 : -1)));
  if (list.includes('boss')) { G.msg = 'الحارس الكبير وصل!'; G.msgT = 2.5; fx.push({ k: 'boss' }); }
}

// ---------------------------------------------------------------- الضرب
function playerCanBeHit(p) { return p && p.st !== 'dead' && p.st !== 'down' && p.st !== 'special' && p.inv <= 0; }
function enemyCanBeHit(e) { return e.st !== 'dead' && e.st !== 'down' && e.st !== 'getup'; }

function knock(t, dir, kb, up) {
  t.st = 'down'; t.stT = 0; t.lie = 0; t.vx = dir * kb; t.vz = up || 430; t.z = Math.max(t.z, 1);
}

// هجمة لاعب على الأعداء والبراميل
function playerAttack(p, s) {
  let landed = false;
  for (const e of G.enemies) {
    if (!enemyCanBeHit(e)) continue;
    if (p.hitSet && p.hitSet.has(e.id)) continue;
    const big = e.type === 'boss' ? 25 : 0;
    const dx = (e.x - p.x) * p.f;
    if (dx < -12 || dx > s.reach + big) continue;
    if (Math.abs(e.y - p.y) > s.depth) continue;
    if (Math.abs(e.z - p.z) > 70) continue;
    if (p.hitSet) p.hitSet.add(e.id);
    landed = true;
    e.hp -= s.dmg; e.hitT = 2.5; e.lastHitBy = p.slot;
    p.en = Math.min(100, p.en + 7);
    p.score += s.dmg;
    const heavy = s.kd || e.hp <= 0;
    fx.push({ k: 'hit', x: Math.round(e.x), y: Math.round(e.y), z: Math.round(e.z + 70), h: heavy ? 1 : 0 });
    // الزعيم ما يطيح إلا من الضربات القوية جداً
    if (e.hp <= 0 || (s.kd && (e.type !== 'boss' || s.dmg >= 20))) knock(e, p.f, s.kb, e.type === 'boss' ? 300 : 430);
    else { e.st = 'hurt'; e.stT = 0; e.vx = p.f * s.kb * 0.45; }
  }
  for (const o of G.props) {
    if (o.broken) continue;
    const dx = (o.x - p.x) * p.f;
    if (dx < -12 || dx > s.reach + 5 || Math.abs(o.y - p.y) > s.depth + 6) continue;
    o.broken = true; landed = true;
    fx.push({ k: 'break', x: Math.round(o.x), y: Math.round(o.y) });
    const r = Math.random();
    if (r < 0.55) G.items.push({ id: nextId++, kind: 'chicken', x: o.x + p.f * 30, y: o.y + 6 });
    else if (r < 0.9) G.items.push({ id: nextId++, kind: 'bread', x: o.x + p.f * 30, y: o.y + 6 });
  }
  return landed;
}

function enemyAttack(e, reach, dmg, kd) {
  for (const p of players) {
    if (!playerCanBeHit(p)) continue;
    if (e.hitSet && e.hitSet.has(p.id)) continue;
    const dx = (p.x - e.x) * e.f;
    if (dx < -12 || dx > reach) continue;
    if (Math.abs(p.y - e.y) > (e.type === 'boss' ? 30 : 22)) continue;
    if (p.z > 55) continue;
    if (e.hitSet) e.hitSet.add(p.id);
    p.hp -= dmg;
    p.en = Math.min(100, p.en + 4);
    fx.push({ k: 'hurt', x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z + 75), h: kd ? 1 : 0 });
    if (p.hp <= 0 || kd) knock(p, e.f, 240, 420);
    else { p.st = 'hurt'; p.stT = 0; p.vx = e.f * 120; }
  }
}

// ---------------------------------------------------------------- تحديث اللاعب
function updatePlayer(p, c, dt) {
  p.stT += dt;
  p.inv = Math.max(0, p.inv - dt);
  p.comboT -= dt;
  p.cdPee = Math.max(0, p.cdPee - dt);
  p.cdPoop = Math.max(0, p.cdPoop - dt);
  if (c.actT > 0) c.actT -= dt; else c.act = null;

  if (p.st === 'dead') {
    p.respT -= dt;
    if (p.respT <= 0 && p.lives > 0) {
      p.lives--; p.hp = 100; p.st = 'jump'; p.stT = 0; p.z = 320; p.vz = 0; p.vx = 0;
      p.x = clamp(G.camX + 150, G.camX + 40, G.camX + VIEW_W - 40); p.inv = 2.5; p.jk = true;
      fx.push({ k: 'respawn', x: Math.round(p.x), y: Math.round(p.y) });
    }
    return;
  }

  const k = c.keys;
  const mx = (k.r ? 1 : 0) - (k.l ? 1 : 0);
  const my = (k.d ? 1 : 0) - (k.u ? 1 : 0);
  const air = p.z > 0 || p.vz > 0;

  // فيزياء الهواء
  if (air) {
    p.vz -= GRAV * dt; p.z += p.vz * dt;
    if (p.z <= 0) {
      p.z = 0; p.vz = 0;
      if (p.st === 'jump' || p.st === 'jumpkick') { p.st = 'idle'; p.stT = 0; }
      if (p.st === 'down') fx.push({ k: 'thud', x: Math.round(p.x), y: Math.round(p.y) });
    }
  }
  p.x += p.vx * dt;
  if (!air || p.st === 'down') p.vx *= Math.max(0, 1 - 9 * dt);

  const takeAct = () => { const a = c.act; c.act = null; c.actT = 0; return a; };

  switch (p.st) {
    case 'idle':
    case 'walk': {
      const a = c.act;
      if (a === 'p') {
        takeAct();
        p.combo = p.comboT > 0 ? (p.combo % 3) + 1 : 1;
        p.comboT = 0.55;
        p.st = 'punch'; p.stT = 0; p.done = false; p.hitSet = new Set(); p.vx = 0;
        fx.push({ k: 'swing' });
        break;
      }
      if (a === 'k') { takeAct(); p.st = 'kick'; p.stT = 0; p.done = false; p.hitSet = new Set(); p.vx = p.f * 60; fx.push({ k: 'swing' }); break; }
      if (a === 'j') { takeAct(); p.st = 'jump'; p.stT = 0; p.vz = 640; p.z = 1; p.vx = mx * 230; p.jk = false; fx.push({ k: 'jump' }); break; }
      if (a === 'v') {
        takeAct();
        if (p.cdPee <= 0) { p.cdPee = 3; p.st = 'pee'; p.stT = 0; p.tick = 0; p.vx = 0; }
        break;
      }
      if (a === 'b') {
        takeAct();
        if (p.cdPoop <= 0) { p.cdPoop = 4; p.st = 'poop'; p.stT = 0; p.done = false; p.vx = 0; }
        break;
      }
      if (a === 's') {
        takeAct();
        if (p.en >= 50) {
          p.en -= 50; p.st = 'special'; p.stT = 0; p.done = false; p.vx = 0;
          fx.push({ k: 'specstart', x: Math.round(p.x), y: Math.round(p.y) });
        }
        break;
      }
      if (mx || my) {
        p.x += mx * 225 * dt; p.y += my * 150 * dt;
        if (mx) p.f = mx;
        if (p.st !== 'walk') { p.st = 'walk'; p.stT = 0; }
      } else if (p.st !== 'idle') { p.st = 'idle'; p.stT = 0; }
      break;
    }
    case 'punch': {
      const strong = p.combo === 3;
      const hitAt = strong ? 0.12 : 0.07;
      const dur = strong ? 0.42 : 0.24;
      if (!p.done && p.stT >= hitAt) {
        p.done = true;
        playerAttack(p, strong
          ? { reach: 78, depth: 26, dmg: 14, kd: true, kb: 300 }
          : { reach: 68, depth: 24, dmg: 7, kd: false, kb: 120 });
      }
      if (p.stT >= dur) { p.st = 'idle'; p.stT = 0; }
      break;
    }
    case 'kick': {
      if (!p.done && p.stT >= 0.13) { p.done = true; playerAttack(p, { reach: 84, depth: 26, dmg: 11, kd: false, kb: 260 }); }
      if (p.stT >= 0.4) { p.st = 'idle'; p.stT = 0; }
      break;
    }
    case 'jump': {
      if (mx) { p.vx = mx * 230; p.f = mx; }
      p.y += my * 90 * dt;
      if (!p.jk && (c.act === 'p' || c.act === 'k') && p.z > 15) {
        takeAct(); p.jk = true; p.st = 'jumpkick'; p.stT = 0; p.hitSet = new Set(); fx.push({ k: 'swing' });
      }
      break;
    }
    case 'jumpkick': {
      if (p.stT < 0.35) playerAttack(p, { reach: 80, depth: 26, dmg: 15, kd: true, kb: 320 });
      break;
    }
    case 'special': {
      if (!p.done && p.stT >= 0.25) {
        p.done = true;
        fx.push({ k: 'spec', x: Math.round(p.x), y: Math.round(p.y) });
        for (const e of G.enemies) {
          if (!enemyCanBeHit(e)) continue;
          if (Math.hypot(e.x - p.x, (e.y - p.y) * 1.6) > 200) continue;
          e.hp -= 25; e.hitT = 2.5; e.lastHitBy = p.slot; p.score += 25;
          fx.push({ k: 'hit', x: Math.round(e.x), y: Math.round(e.y), z: 70, h: 1 });
          knock(e, e.x >= p.x ? 1 : -1, 340, e.type === 'boss' ? 250 : 500);
        }
      }
      if (p.stT >= 0.7) { p.st = 'idle'; p.stT = 0; p.inv = 0.4; }
      break;
    }
    case 'pee': {
      p.tick += dt;
      if (p.stT >= 0.15 && p.tick >= 0.15) {
        p.tick = 0; p.hitSet = new Set();
        fx.push({ k: 'pee', x: Math.round(p.x), y: Math.round(p.y), f: p.f });
        playerAttack(p, { reach: 140, depth: 22, dmg: 3, kd: false, kb: 30 });
      }
      if (p.stT >= 1.0) { p.st = 'idle'; p.stT = 0; }
      break;
    }
    case 'poop': {
      if (!p.done && p.stT >= 0.45) {
        p.done = true;
        G.hazards.push({ id: nextId++, x: p.x - p.f * 34, y: p.y, t: 0, owner: p.slot });
        fx.push({ k: 'poop', x: Math.round(p.x - p.f * 34), y: Math.round(p.y) });
      }
      if (p.stT >= 0.8) { p.st = 'idle'; p.stT = 0; }
      break;
    }
    case 'hurt': {
      if (p.stT >= 0.35) { p.st = 'idle'; p.stT = 0; }
      break;
    }
    case 'down': {
      if (p.z === 0) {
        p.lie += dt;
        if (p.lie >= 0.9) {
          if (p.hp <= 0) {
            p.st = 'dead'; p.stT = 0; p.respT = 3; p.hp = 0;
            fx.push({ k: 'ko', x: Math.round(p.x), y: Math.round(p.y) });
          } else { p.st = 'idle'; p.stT = 0; p.inv = 1.2; }
        }
      }
      break;
    }
  }

  // الأكل
  for (let i = G.items.length - 1; i >= 0; i--) {
    const it = G.items[i];
    if (p.z < 25 && p.hp > 0 && Math.abs(it.x - p.x) < 32 && Math.abs(it.y - p.y) < 24) {
      const heal = it.kind === 'chicken' ? 40 : 18;
      p.hp = Math.min(100, p.hp + heal);
      fx.push({ k: 'pick', x: Math.round(it.x), y: Math.round(it.y), v: heal });
      G.items.splice(i, 1);
    }
  }

  p.x = clamp(p.x, G.camX + 28, G.camX + VIEW_W - 28);
  p.y = clamp(p.y, YMIN, YMAX);
}

// ---------------------------------------------------------------- ذكاء الأعداء
function nearestPlayer(e) {
  let best = null, bd = 1e9;
  for (const p of alivePlayers()) {
    const d = Math.abs(p.x - e.x) + Math.abs(p.y - e.y) * 1.5;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function updateEnemy(e, dt) {
  const d = ETYPES[e.type];
  e.stT += dt; e.cd -= dt; e.hitT -= dt;
  const air = e.z > 0 || e.vz > 0;
  if (air) {
    e.vz -= GRAV * dt; e.z += e.vz * dt;
    if (e.z <= 0) { e.z = 0; e.vz = 0; if (e.st === 'down') fx.push({ k: 'thud', x: Math.round(e.x), y: Math.round(e.y) }); }
  }
  e.x += e.vx * dt;
  if (!air) e.vx *= Math.max(0, 1 - 8 * dt);

  const t = nearestPlayer(e);
  switch (e.st) {
    case 'walk': {
      if (!t) break;
      e.modeT -= dt;
      if (e.modeT <= 0) {
        e.mode = Math.random() < (e.type === 'boss' ? 0.8 : 0.6) ? 'go' : 'wait';
        e.modeT = rnd(1.5, 3.2); e.yoff = rnd(-70, 70);
      }
      const side = e.x < t.x ? -1 : 1;
      let tx, ty;
      if (e.mode === 'go') { tx = t.x + side * d.range * 0.75; ty = t.y; }
      else { tx = t.x + side * (d.range + 120); ty = clamp(t.y + e.yoff, YMIN, YMAX); }
      const dx = tx - e.x, dy = ty - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) { e.x += dx / dist * d.spd * dt; e.y += dy / dist * d.spd * 0.7 * dt; e.moving = true; }
      else e.moving = false;
      e.f = t.x > e.x ? 1 : -1;

      // الزعيم يندفع لما يكون بعيد
      if (e.type === 'boss' && e.cd <= 0 && Math.abs(t.x - e.x) > 220 && Math.random() < 0.02) {
        e.st = 'chargeup'; e.stT = 0; break;
      }
      if (e.cd <= 0 && Math.abs(t.x - e.x) < d.range + 10 && Math.abs(t.y - e.y) < 18 && t.z < 45) {
        e.st = 'windup'; e.stT = 0;
      }
      break;
    }
    case 'windup':
      if (e.stT >= d.wind) { e.st = 'attack'; e.stT = 0; e.hitSet = new Set(); fx.push({ k: 'swing' }); }
      break;
    case 'attack':
      if (e.stT < 0.1) enemyAttack(e, d.range + 12, d.dmg, e.type === 'boss' || (e.type === 'guard' && Math.random() < 0.3));
      if (e.stT >= 0.3) { e.st = 'walk'; e.stT = 0; e.cd = d.cd * rnd(0.8, 1.4); }
      break;
    case 'chargeup':
      if (t) e.f = t.x > e.x ? 1 : -1;
      if (e.stT >= 0.6) { e.st = 'charge'; e.stT = 0; e.vx = e.f * 560; e.hitSet = new Set(); fx.push({ k: 'roar' }); }
      break;
    case 'charge':
      e.vx = e.f * 560;
      enemyAttack(e, 70, 20, true);
      if (e.stT >= 0.75 || e.x < G.camX + 30 || e.x > G.camX + VIEW_W - 30) { e.st = 'walk'; e.stT = 0; e.vx = 0; e.cd = d.cd * 1.5; }
      break;
    case 'hurt':
      if (e.stT >= 0.38) { e.st = 'walk'; e.stT = 0; e.cd = Math.max(e.cd, 0.3); }
      break;
    case 'down':
      if (e.z === 0) {
        e.lie += dt;
        if (e.hp <= 0 && e.lie > 0.3) {
          e.st = 'dead'; e.stT = 0;
          const killer = players[e.lastHitBy];
          if (killer) killer.score += d.score;
          fx.push({ k: 'ko', x: Math.round(e.x), y: Math.round(e.y) });
        } else if (e.lie >= (e.type === 'boss' ? 0.6 : 1.0)) { e.st = 'getup'; e.stT = 0; }
      }
      break;
    case 'getup':
      if (e.stT >= 0.4) { e.st = 'walk'; e.stT = 0; e.cd = Math.max(e.cd, 0.5); }
      break;
  }
  e.y = clamp(e.y, YMIN, YMAX);
  if (e.st !== 'dead') e.x = clamp(e.x, G.camX - 120, G.camX + VIEW_W + 120);
}

function separateEnemies() {
  const es = G.enemies;
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const a = es[i], b = es[j];
    if (a.st === 'dead' || b.st === 'dead') continue;
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) < 34 && Math.abs(dy) < 16) {
      const push = dy >= 0 ? 1 : -1;
      a.y -= push * 0.8; b.y += push * 0.8;
      const px = dx >= 0 ? 1 : -1;
      a.x -= px * 0.6; b.x += px * 0.6;
    }
  }
}

// ---------------------------------------------------------------- خطوة اللعبة
function step(dt) {
  if (G.ph !== 'play') return;
  if (G.msgT > 0) G.msgT -= dt;

  for (const c of clients.values()) {
    if (c.slot !== null && players[c.slot]) updatePlayer(players[c.slot], c, dt);
  }
  for (const e of G.enemies) updateEnemy(e, dt);
  // الفخاخ: العدو اللي يدعس عليها ينزلق ويطيح
  for (let i = G.hazards.length - 1; i >= 0; i--) {
    const h = G.hazards[i];
    h.t += dt;
    let hit = false;
    for (const e of G.enemies) {
      if (!enemyCanBeHit(e) || e.z > 0) continue;
      if (Math.abs(e.x - h.x) < 30 && Math.abs(e.y - h.y) < 18) {
        e.hp -= 14; e.hitT = 2.5; e.lastHitBy = h.owner;
        const owner = players[h.owner]; if (owner) owner.score += 14;
        fx.push({ k: 'hit', x: Math.round(e.x), y: Math.round(e.y), z: 40, h: 1 });
        knock(e, e.f * -1, 160, e.type === 'boss' ? 200 : 380);
        hit = true; break;
      }
    }
    if (hit || h.t > 20) G.hazards.splice(i, 1);
  }
  separateEnemies();
  G.enemies = G.enemies.filter(e => !(e.st === 'dead' && e.stT > 1.3));

  // الكاميرا تمشي لقدام بس
  const alive = alivePlayers();
  if (alive.length) {
    let minX = Infinity, maxX = -Infinity;
    for (const p of alive) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); }
    const lockMax = G.zi < ZONES.length ? ZONES[G.zi].cam : LEVEL_W - VIEW_W;
    let target = (minX + maxX) / 2 - VIEW_W * 0.42;
    target = Math.min(target, lockMax, minX - 60, LEVEL_W - VIEW_W);
    if (target > G.camX) G.camX = Math.min(target, G.camX + 420 * dt);
    if (G.go && G.zi > 0 && G.camX > ZONES[G.zi - 1].cam + 120) G.go = false;
  }

  // المناطق والموجات
  const z = ZONES[G.zi];
  if (z && !G.zoneActive && G.camX >= z.cam - 1) {
    G.zoneActive = true; G.waveI = 0; G.waveT = 0; G.go = false;
    G.msg = z.name; G.msgT = 2;
    spawnWave();
  }
  if (G.zoneActive && G.enemies.every(e => e.st === 'dead')) {
    G.waveT += dt;
    if (G.waveT > 1.1) {
      G.waveT = 0; G.waveI++;
      if (G.waveI < z.waves.length) spawnWave();
      else {
        G.zoneActive = false; G.zi++;
        if (G.zi >= ZONES.length) { G.ph = 'win'; fx.push({ k: 'win' }); }
        else { G.go = true; fx.push({ k: 'go' }); }
      }
    }
  }

  // خسارة: كل اللاعبين ماتوا وخلصت أرواحهم
  const act = activePlayers();
  if (act.length && act.every(p => p.st === 'dead' && p.lives <= 0)) { G.ph = 'over'; fx.push({ k: 'lose' }); }
}

// ---------------------------------------------------------------- الإرسال
const r = v => Math.round(v);
function snapshot() {
  const roster = [];
  for (const c of clients.values()) if (c.name) roster.push({ n: c.name, s: c.slot });
  return JSON.stringify({
    t: 's', ph: G.ph, cam: r(G.camX), go: G.go, msg: G.msgT > 0 ? G.msg : '', zi: G.zi, zn: ZONES.length,
    roster,
    p: players.filter(Boolean).map(p => ({
      id: p.id, sl: p.slot, n: p.name, ch: p.ch, x: r(p.x), y: r(p.y), z: r(p.z), f: p.f, st: p.st,
      tt: +p.stT.toFixed(2), hp: Math.max(0, r(p.hp)), lv: p.lives, en: r(p.en), inv: p.inv > 0 ? 1 : 0,
      cb: p.combo, sc: p.score, rs: p.st === 'dead' ? +p.respT.toFixed(1) : 0,
    })),
    e: G.enemies.map(e => ({
      id: e.id, ty: e.type, x: r(e.x), y: r(e.y), z: r(e.z), f: e.f, st: e.st, tt: +e.stT.toFixed(2),
      hp: Math.max(0, r(e.hp)), mh: e.maxHp, sh: e.hitT > 0 ? 1 : 0, mv: e.moving ? 1 : 0,
    })),
    o: G.props.map(o => ({ id: o.id, x: r(o.x), y: r(o.y), b: o.broken ? 1 : 0 })),
    it: G.items.map(i => ({ id: i.id, k: i.kind, x: r(i.x), y: r(i.y) })),
    hz: G.hazards.map(h => ({ id: h.id, x: r(h.x), y: r(h.y) })),
    fx,
  });
}

function broadcast() {
  const msg = snapshot();
  fx = [];
  for (const ws of clients.keys()) if (ws.readyState === 1) ws.send(msg);
}

// ---------------------------------------------------------------- الاتصال
const wss = new WebSocketServer({ server, maxPayload: 4096 });
wss.on('connection', ws => {
  const c = { name: null, slot: null, keys: { l: 0, r: 0, u: 0, d: 0 }, act: null, actT: 0 };
  clients.set(ws, c);
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'join' && !c.name) {
      c.name = String(m.name || '').replace(/[<>]/g, '').trim().slice(0, 14) || 'مجهول';
      const free = players[0] === null && ![...clients.values()].some(o => o !== c && o.slot === 0) ? 0
                 : players[1] === null && ![...clients.values()].some(o => o !== c && o.slot === 1) ? 1 : null;
      c.slot = free;
      if (free !== null && G.ph === 'play') players[free] = makePlayer(free, c.name);
      ws.send(JSON.stringify({ t: 'welcome', slot: c.slot }));
      console.log(`دخل: ${c.name} ${c.slot === null ? '(متفرج)' : '(لاعب ' + (c.slot + 1) + ')'}`);
    } else if (m.t === 'in' && m.k) {
      c.keys = { l: !!m.k.l, r: !!m.k.r, u: !!m.k.u, d: !!m.k.d };
    } else if (m.t === 'act' && ['p', 'k', 'j', 's', 'v', 'b'].includes(m.a)) {
      c.act = m.a; c.actT = 0.25;
    } else if (m.t === 'start' && c.slot !== null && G.ph !== 'play') {
      newGame();
    }
  });
  ws.on('close', () => {
    if (c.slot !== null) { players[c.slot] = null; console.log(`طلع: ${c.name}`); }
    clients.delete(ws);
    if (![...clients.values()].some(o => o.slot !== null)) backToLobby();
  });
});

let acc = 0, last = process.hrtime.bigint(), tick = 0;
setInterval(() => {
  const now = process.hrtime.bigint();
  acc += Number(now - last) / 1e9; last = now;
  if (acc > 0.25) acc = 0.25;
  while (acc >= DT) { step(DT); acc -= DT; tick++; }
  broadcast();
}, 1000 / 30);

server.listen(PORT, () => {
  console.log('==============================================');
  console.log('  شارع الفوضى شغالة!');
  console.log(`  افتح في متصفحك: http://localhost:${PORT}`);
  console.log('==============================================');
});
