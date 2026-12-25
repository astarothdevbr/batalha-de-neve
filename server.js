'use strict';
/* ============================================================
   Batalha de Neve — servidor
   Rotas: / -> hub  |  /natal/ -> história  |  /duelo/ -> online (1v1 até 4)
   WebSocket em /ws. Dependência: ws.
   ============================================================ */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || process.argv[2] || 8080);
const PUB_DIR = path.join(__dirname, 'public');
const NATAL_DIR = fs.existsSync(path.join(__dirname, 'jogo-natal')) ? path.join(__dirname, 'jogo-natal') : path.join(__dirname, '..', 'jogo-natal');

/* ---------- Mundo ---------- */
const W = 960, H = 540, GROUND_Y = 448;
const GRAV = 2300, JUMP_V = -880, SPEED = 320, HERO_W = 64;
const ARENA_W = 3200;
const MAX_HP = 100, TARGET_POINTS = 5, MATCH_TIME = 90;
const RESPAWN_S = 3, SPAWN_INVULN = 1200, HIT_INVULN = 800;
const HEAL_WINDOW_S = 3.8, JUMP_BUF_MS = 130, COYOTE_MS = 90, STEP_UP_PX = 16;
const CHARGE_TIME = 0.7, COUNTDOWN_MS = 2500;
const STAR_HEAL = 20, STAR_RESPAWN_MS = 9000, STARS_ACTIVE = 3;
const MAX_PLAYERS = 4;

const CHARS = [
  { id: 'arthur', name: 'Arthur' },
  { id: 'malu', name: 'Malu' },
  { id: 'luiz', name: 'Luiz' },
  { id: 'renata', name: 'Renata' }
];

/* posição inicial por slot (esquerda, direita, esquerda-centro, direita-centro) */
const SPAWNS = [120, 3016, 640, 2496];

/* retângulos sólidos (y = topo) */
const SOLIDS = [
  { x: 380, y: GROUND_Y - 110, w: 130, h: 110 },
  { x: 900, y: GROUND_Y - 130, w: 140, h: 130 },
  { x: 2120, y: GROUND_Y - 120, w: 150, h: 120 },
  { x: 2650, y: GROUND_Y - 110, w: 130, h: 110 },
  { x: 620, y: 302, w: 190, h: 22 },
  { x: 1180, y: 300, w: 200, h: 22 },
  { x: 1560, y: 206, w: 190, h: 22 },
  { x: 1820, y: 300, w: 190, h: 22 },
  { x: 2360, y: 302, w: 200, h: 22 }
];

const STAR_SPOTS = [
  { x: 300, y: 395 }, { x: 700, y: 395 }, { x: 1060, y: 395 }, { x: 1520, y: 395 },
  { x: 2800, y: 395 }, { x: 715, y: 250 }, { x: 1655, y: 154 }, { x: 2460, y: 250 }
];

/* ---------- utilidades ---------- */
function r2(n) { return Math.round(n * 100) / 100; }
function randCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = '';
  for (let i = 0; i < 4; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

/* ---------- salas ---------- */
const rooms = new Map();

function makeRoom(code) {
  return {
    code, slots: [null, null, null, null], players: [null, null, null, null],
    host: 0, projs: [], stars: [], phase: 'lobby', phaseUntil: 0, msg: '',
    roundTime: MATCH_TIME, winner: -1, lastTick: Date.now()
  };
}

function createPlayer(slot, ch, skin) {
  return {
    slot, ch, skin, x: SPAWNS[slot], y: GROUND_Y, vy: 0, onGround: true,
    face: slot % 2 === 0 ? 1 : -1, hp: MAX_HP, invUntil: 0, alive: true,
    healStart: 0, healEnd: 0, healFrom: MAX_HP, jumpAt: 0, groundAt: 0,
    respawnAt: 0, charging: false, charge: 0, nextShot: 0,
    keys: { l: false, r: false }, jumpQ: false, moving: false, points: 0
  };
}

function resetStars(room) {
  const order = STAR_SPOTS.map((s, i) => i).sort(() => Math.random() - 0.5);
  room.stars = STAR_SPOTS.map((s, i) => ({
    x: s.x, y: s.y, taken: order.indexOf(i) >= STARS_ACTIVE, respawnAt: 0
  }));
}

function resetPlayers(room) {
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = room.players[i];
    if (!p) continue;
    p.x = SPAWNS[i]; p.y = GROUND_Y; p.vy = 0; p.onGround = true; p.hp = MAX_HP;
    p.alive = true; p.respawnAt = 0; p.invUntil = 0; p.charging = false; p.charge = 0;
    p.healEnd = 0; p.jumpAt = 0; p.groundAt = 0; p.jumpQ = false;
    p.nextShot = 0; p.points = 0; p.keys.l = false; p.keys.r = false; p.jumpQ = false;
    p.face = i % 2 === 0 ? 1 : -1;
  }
}

function resetToLobby(room) {
  room.phase = 'lobby';
  room.phaseUntil = 0;
  room.msg = '';
  room.winner = -1;
  room.projs = [];
  room.roundTime = MATCH_TIME;
  resetPlayers(room);
  resetStars(room);
}

function resetMatch(room, now) {
  room.projs = [];
  room.winner = -1;
  room.roundTime = MATCH_TIME;
  resetPlayers(room);
  resetStars(room);
  room.phase = 'countdown';
  room.phaseUntil = now + COUNTDOWN_MS;
  room.msg = '';
}

function endMatch(room, now, winSlot) {
  if (room.phase !== 'play') return;
  let best = winSlot;
  if (best < 0) {
    let bestPts = -1; best = -1; let tie = false;
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const p = room.players[i];
      if (!p) continue;
      if (p.points > bestPts) { bestPts = p.points; best = i; tie = false; }
      else if (p.points === bestPts) tie = true;
    }
    if (tie) best = -1;
  }
  room.winner = best;
  room.phase = 'matchover';
  room.phaseUntil = 0;
  room.msg = best >= 0 ? CHARS[room.players[best].ch].name + ' venceu!' : 'Empate!';
  room.projs = [];
}

/* ---------- snapshot / broadcast ---------- */
function snapshot(room, now) {
  const ps = room.players.map(p => p ? [
    r2(p.x), r2(p.y), p.face, p.onGround ? 1 : 0, p.hp,
    p.alive ? 1 : 0, now < p.invUntil ? 1 : 0,
    p.charging ? Math.min(1, p.charge / CHARGE_TIME) : 0,
    p.alive ? 0 : Math.max(0, Math.ceil((p.respawnAt - now) / 1000)),
    p.moving ? 1 : 0, p.charging ? 1 : 0, p.skin, p.points, p.ch
  ] : null);
  return JSON.stringify({
    t: 's', phase: room.phase, msg: room.msg, until: Math.max(0, room.phaseUntil - now),
    time: Math.max(0, Math.ceil(room.roundTime)), mw: room.winner, host: room.host,
    p: ps,
    b: room.projs.map(b => [r2(b.x), r2(b.y), b.ch ? 1 : 0, b.skin]),
    st: room.stars.filter(s => !s.taken).map(s => [s.x, s.y])
  });
}

function broadcast(room, now) {
  const msg = snapshot(room, now);
  for (const s of room.slots) {
    if (s && s.ws.readyState === 1) { try { s.ws.send(msg); } catch (e) {} }
  }
}

function send(ws, obj) {
  if (ws.readyState === 1) { try { ws.send(JSON.stringify(obj)); } catch (e) {} }
}

/* ---------- disparo ---------- */
function fire(room, p, now) {
  const charged = p.charge >= CHARGE_TIME;
  if (now < p.nextShot) return;
  p.nextShot = now + (charged ? 1300 : 550);

  let target = null, bestD = 1e9;
  for (const q of room.players) {
    if (!q || q === p || !q.alive) continue;
    const d = Math.abs((q.x + HERO_W / 2) - (p.x + HERO_W / 2));
    if (d < bestD) { bestD = d; target = q; }
  }

  const sx = p.x + HERO_W / 2;
  const sy = p.y - 26;
  let tx, ty;
  if (target) { tx = target.x + HERO_W / 2; ty = target.y - 26; }
  else { tx = sx + p.face * 16 + p.face * 380; ty = sy; }

  const dx = tx - sx, dy = ty - sy;
  const dist = Math.hypot(dx, dy);
  const G = 1200;
  const T = Math.min(1.05, Math.max(0.3, dist / (charged ? 720 : 560)));
  room.projs.push({
    x: sx, y: sy, vx: dx / T, vy: (dy - 0.5 * G * T * T) / T,
    g: G, owner: p.slot, dmg: charged ? 35 : 20, ch: charged, skin: p.skin, ttl: T + 0.25
  });
  p.charge = 0;
}

/* ---------- simulação ---------- */
function updatePlayers(room, now, dt) {
  for (const p of room.players) {
    if (!p) continue;

    if (!p.alive) {
      if (room.phase === 'play' && now >= p.respawnAt) {
        p.alive = true; p.hp = MAX_HP; p.x = SPAWNS[p.slot]; p.y = GROUND_Y;
        p.vy = 0; p.onGround = true; p.invUntil = now + SPAWN_INVULN;
        p.charging = false; p.charge = 0;
        p.face = p.slot % 2 === 0 ? 1 : -1;
      }
      continue;
    }

    /* cura ao matar: linear de healFrom ate 100% dentro de HEAL_WINDOW_S */
    if (p.healEnd && now < p.healEnd) {
      const hw = Math.max(1, p.healEnd - p.healStart);
      const ht = Math.min(1, (now - p.healStart) / hw);
      p.hp = Math.max(p.hp, Math.min(MAX_HP, p.healFrom + (MAX_HP - p.healFrom) * ht));
      if (p.hp >= MAX_HP) p.healEnd = 0;
    }

    const k = p.keys;
    const vx = (k.r ? SPEED : 0) - (k.l ? SPEED : 0);
    if (vx !== 0) p.face = vx > 0 ? 1 : -1;
    p.moving = vx !== 0;

    let nx = p.x + vx * dt;
    if (nx < 0) nx = 0;
    if (nx > ARENA_W - HERO_W) nx = ARENA_W - HERO_W;

    let bumped = false;
    for (const s of SOLIDS) {
      if (nx + HERO_W > s.x && nx < s.x + s.w && p.y > s.y + 6) {
        if (p.y - s.y <= STEP_UP_PX) { p.y = s.y; p.vy = 0; p.onGround = true; continue; }
        if (vx > 0) { nx = Math.min(nx, s.x - HERO_W); bumped = true; }
        else if (vx < 0) { nx = Math.max(nx, s.x + s.w); bumped = true; }
      }
    }
    p.x = nx;
    if (bumped && p.onGround) p.jumpQ = true;

    /* pulo com buffer (130 ms) + coyote time (90 ms) */
    if (p.onGround) p.groundAt = now;
    const canJump = p.onGround || (now - p.groundAt <= COYOTE_MS && p.vy >= 0);
    if ((p.jumpQ || (p.jumpAt && now <= p.jumpAt)) && canJump) {
      p.vy = JUMP_V; p.onGround = false; p.jumpAt = 0; p.jumpQ = false;
    } else {
      p.jumpQ = false;
      if (p.jumpAt && now > p.jumpAt) p.jumpAt = 0;
    }

    p.vy += GRAV * dt;
    let ny = p.y + p.vy * dt;
    let gl = GROUND_Y;
    for (const s of SOLIDS) {
      if (p.x + HERO_W * 0.72 > s.x && p.x + HERO_W * 0.28 < s.x + s.w &&
          p.y <= s.y + 2 && ny >= s.y) {
        gl = Math.min(gl, s.y);
      }
    }
    if (ny >= gl) { ny = gl; p.vy = 0; p.onGround = true; }
    else p.onGround = false;
    p.y = ny;

    if (p.charging) {
      p.charge += dt;
      if (p.charge > 1.2) p.charge = 1.2;
    }
  }
}

function updateProjs(room, now, dt) {
  for (let i = room.projs.length - 1; i >= 0; i--) {
    const b = room.projs[i];
    const px = b.x, py = b.y;
    /* integração exata do arco (sem viés de Euler): com dt variável o projétil caía
       abaixo do alvo e morria no chão antes de encostar nele em tiros longos */
    b.x += b.vx * dt;
    b.y += b.vy * dt + 0.5 * b.g * dt * dt;
    b.vy += b.g * dt;
    b.ttl -= dt;

    let dead = b.ttl <= 0 || b.x < -40 || b.x > ARENA_W + 40 || b.y < -60 || b.y > GROUND_Y + 6;
    if (!dead) {
      const sx = b.x - px, sy = b.y - py;
      const seg2 = sx * sx + sy * sy;
      for (const q of room.players) {
        if (!q || q.slot === b.owner || !q.alive || now < q.invUntil) continue;
        const cx = q.x + HERO_W / 2, cy = q.y - 26;
        /* colisão ao longo do trecho percorrido no tick (não só no ponto final):
           em tiros longos o projétil anda ~90 px por tick e passaria "através" do alvo */
        let u = seg2 > 0 ? ((cx - px) * sx + (cy - py) * sy) / seg2 : 0;
        if (u < 0) u = 0; else if (u > 1) u = 1;
        const ex = (px + sx * u) - cx, ey = (py + sy * u) - cy;
        if (ex * ex + ey * ey < 34 * 34) {
          dead = true;
          q.hp = Math.max(0, q.hp - b.dmg);
          q.invUntil = now + HIT_INVULN;
          if (q.hp <= 0) {
            q.alive = false;
            q.respawnAt = now + RESPAWN_S * 1000;
            q.charging = false;
            q.charge = 0;
            q.healEnd = 0;
            const killer = room.players[b.owner];
            if (killer) {
              killer.points++;
              if (killer.alive && killer.hp < MAX_HP) {
                killer.healStart = now;
                killer.healEnd = now + HEAL_WINDOW_S * 1000;
                killer.healFrom = killer.hp;
              }
              if (killer.points >= TARGET_POINTS) endMatch(room, now, killer.slot);
            }
          }
          break;
        }
      }
    }
    if (dead) room.projs.splice(i, 1);
    if (room.phase === 'matchover') return;
  }
}

function updateStars(room, now) {
  for (const s of room.stars) {
    if (s.taken) {
      if (s.respawnAt && now >= s.respawnAt) {
        const active = room.stars.filter(x => !x.taken).length;
        if (active < STARS_ACTIVE) { s.taken = false; s.respawnAt = 0; }
      }
      continue;
    }
    for (const p of room.players) {
      if (!p || !p.alive) continue;
      const dx = (p.x + HERO_W / 2) - s.x;
      const dy = (p.y - 26) - s.y;
      if (dx * dx + dy * dy < 40 * 40) {
        p.hp = Math.min(MAX_HP, p.hp + STAR_HEAL);
        s.taken = true;
        s.respawnAt = now + STAR_RESPAWN_MS;
        break;
      }
    }
  }
}

function tickRoom(room, now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - room.lastTick) / 1000));
  room.lastTick = now;

  const count = room.slots.filter(Boolean).length;
  if (count === 0) return;

  if (room.phase === 'lobby') { broadcast(room, now); return; }

  if (room.phase === 'countdown') {
    if (now >= room.phaseUntil) { room.phase = 'play'; room.msg = ''; room.roundTime = MATCH_TIME; }
    broadcast(room, now);
    return;
  }

  if (room.phase === 'play') {
    if (count < 2) { resetToLobby(room); broadcast(room, now); return; }
    room.roundTime -= dt;
    updatePlayers(room, now, dt);
    if (room.phase === 'play') updateProjs(room, now, dt);
    if (room.phase === 'play') updateStars(room, now);
    if (room.phase === 'play' && room.roundTime <= 0) endMatch(room, now, -1);
    broadcast(room, now);
    return;
  }

  broadcast(room, now);
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) tickRoom(room, now);
}, 33);

/* ---------- WebSocket ---------- */
const wss = new WebSocketServer({ noServer: true });

function leaveRoom(conn, now) {
  const room = conn.room;
  if (!room) return;
  const slot = conn.slot;
  let leftName = '';
  if (room.slots[slot] && room.slots[slot].ws === conn.ws) {
    if (room.players[slot]) leftName = CHARS[room.players[slot].ch].name;
    room.slots[slot] = null;
    room.players[slot] = null;
  }
  conn.room = null;
  conn.slot = -1;

  const remaining = [];
  for (let i = 0; i < MAX_PLAYERS; i++) if (room.slots[i]) remaining.push(i);
  if (remaining.length === 0) { rooms.delete(room.code); return; }

  if (room.host === slot || !room.slots[room.host]) room.host = remaining[0];

  if (remaining.length < 2) {
    if (room.phase !== 'lobby') resetToLobby(room);
  } else if (room.phase === 'countdown') {
    resetToLobby(room);
  }

  for (const i of remaining) {
    send(room.slots[i].ws, { t: 'oppLeft', msg: leftName ? leftName + ' saiu da sala.' : 'Alguém saiu da sala.' });
  }
  broadcast(room, now);
}

wss.on('connection', ws => {
  const conn = { ws, room: null, slot: -1 };

  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    const now = Date.now();

    if (m.t === 'create' || m.t === 'join') {
      if (conn.room) leaveRoom(conn, now);
      let room, slot;
      if (m.t === 'create') {
        let code;
        do { code = randCode(); } while (rooms.has(code));
        room = makeRoom(code);
        rooms.set(code, room);
        slot = 0;
        room.host = 0;
      } else {
        const code = String(m.code || '').trim().toUpperCase();
        room = rooms.get(code);
        if (!room) return send(ws, { t: 'err', msg: 'Sala não encontrada. Confira o código.' });
        slot = room.slots.findIndex(s => s === null);
        if (slot === -1) return send(ws, { t: 'err', msg: 'Essa sala já está cheia (4 jogadores).' });
        if (room.phase === 'play' || room.phase === 'countdown') {
          return send(ws, { t: 'err', msg: 'Partida em andamento nessa sala. Espere terminar ou crie outra.' });
        }
      }
      const ch = Number(m.ch);
      if (!(ch >= 0 && ch < CHARS.length)) return send(ws, { t: 'err', msg: 'Personagem inválido.' });
      for (let i = 0; i < MAX_PLAYERS; i++) {
        if (room.players[i] && room.players[i].ch === ch) {
          return send(ws, { t: 'err', msg: CHARS[ch].name + ' já está na sala. Escolha outro personagem.' });
        }
      }
      const skin = Math.max(0, Math.min(3, Number(m.skin) || 0));
      room.slots[slot] = { ws };
      room.players[slot] = createPlayer(slot, ch, skin);
      conn.room = room;
      conn.slot = slot;
      send(ws, { t: 'room', code: room.code, you: slot, host: room.host === slot, ch });
      broadcast(room, now);
      return;
    }

    if (!conn.room) return;
    const room = conn.room;
    const p = room.players[conn.slot];

    if (m.t === 'start') {
      if (conn.slot === room.host && room.phase === 'lobby' &&
          room.slots.filter(Boolean).length >= 2) {
        resetMatch(room, now);
        broadcast(room, now);
      }
      return;
    }

    if (m.t === 'rematch') {
      if (conn.slot === room.host && room.phase === 'matchover' &&
          room.slots.filter(Boolean).length >= 2) {
        resetMatch(room, now);
        broadcast(room, now);
      }
      return;
    }

    if (m.t === 'i') {
      if (!p) return;
      p.keys.l = !!m.l;
      p.keys.r = !!m.r;
      if (m.j) { p.jumpQ = true; p.jumpAt = now + JUMP_BUF_MS; }
      const sh = !!m.sh;
      if (sh && !p.charging) { p.charging = true; p.charge = 0; }
      if (!sh && p.charging) {
        p.charging = false;
        if (room.phase === 'play' && p.alive) fire(room, p, now);
        p.charge = 0;
      }
      return;
    }

    if (m.t === 'leave') { leaveRoom(conn, now); return; }
  });

  ws.on('close', () => { leaveRoom(conn, Date.now()); });
  ws.on('error', () => {});
});

/* ---------- HTTP estático ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function serveStatic(root, rel, res) {
  const safe = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  const file = path.join(root, safe);
  if (!file.startsWith(root)) { res.writeHead(403); res.end('403'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 não encontrado');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Content-Length': st.size
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); res.end(); return; }
  if (p === '/duelo') { res.writeHead(302, { Location: '/duelo/' }); res.end(); return; }
  if (p === '/natal') { res.writeHead(302, { Location: '/natal/' }); res.end(); return; }
  if (p === '/') return serveStatic(PUB_DIR, 'hub.html', res);
  if (p.startsWith('/duelo/')) {
    let rel = p.slice('/duelo/'.length);
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    return serveStatic(PUB_DIR, rel, res);
  }
  if (p.startsWith('/natal/')) {
    let rel = p.slice('/natal/'.length);
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    return serveStatic(NATAL_DIR, rel, res);
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('404');
});

server.on('upgrade', (req, socket, head) => {
  let p = '';
  try { p = new URL(req.url, 'http://x').pathname; } catch (e) {}
  if (p !== '/ws') { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('Batalha de Neve - servidor na porta ' + PORT);
  console.log('  Hub:     http://<ip>:' + PORT + '/');
  console.log('  Natal:   http://<ip>:' + PORT + '/natal/');
  console.log('  Duelo:   http://<ip>:' + PORT + '/duelo/');
});
