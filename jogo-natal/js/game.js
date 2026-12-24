'use strict';
/* ============================================================
   O Presente Perdido — fase 16-bit estilo Super Mario World
   Canvas 2D a 480x270 (pixel art), sem dependências externas.
   ============================================================ */
(() => {
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const VW = 480, VH = 270, TILE = 16, ROWS = 17, GROUND_ROW = 13;
  const GROUND_Y = GROUND_ROW * TILE;               // 208

  /* ---------- física (unidades: px virtuais / s) ---------- */
  const ACCEL = 680, WALK_MAX = 132, RUN_MAX = 232, FRICTION = 760, SKID = 1250;
  const GRAV = 1400, JUMP_V = -410, JUMP_HOLD = 0.72, JUMP_CUT = -118, MAX_FALL = 520;

  /* ---------- cenas ---------- */
  const SCENES = [
    {
      title: 'Cena 1 · O Quintal de Casa', theme: 'yard', cols: 58,
      intro: 'Era véspera de Natal e o presente mais especial da família tinha sumido! {HERO} farejou um caminho na neve e saiu correndo atrás dele.',
      sky: ['#263a68', '#5d7fb3'], stars: 3
    },
    {
      title: 'Cena 2 · A Floresta Nevada', theme: 'forest', cols: 66,
      intro: 'Na floresta, as luzinhas mágicas mostravam o caminho entre os pinheiros cobertos de neve. Será que o presente passou por aqui?',
      sky: ['#14224a', '#3b5a94'], stars: 4
    },
    {
      title: 'Cena 3 · A Ponte de Gelo', theme: 'bridge', cols: 62,
      intro: 'Lá estava ele: a ponte de gelo sobre o lago congelado! {HERO} atravessou deslizando com cuidado, seguindo o rastro brilhante.',
      sky: ['#0f1b3d', '#32528c'], stars: 3
    },
    {
      title: 'Cena 4 · A Vila Iluminada', theme: 'village', cols: 66,
      intro: 'Na vila, as casas piscavam em cores e os sinos tocaram. Ali, no alto do morro, dava pra ver uma luzinhas vermelhas: a oficina do Papai Noel!',
      sky: ['#1a2450', '#4a5ea8'], stars: 4
    },
    {
      title: 'Cena 5 · A Oficina do Papai Noel', theme: 'workshop', cols: 60,
      intro: 'No alto do morro, o trenó do Noel esperava. E lá estava ele: o presente perdido, brilhando na neve. {HERO} chegou bem a tempo!',
      sky: ['#101a3e', '#3d4f96'], stars: 3
    }
  ];
  const TOTAL_STARS = SCENES.reduce((a, s) => a + s.stars, 0);

  /* ---------- heróis ---------- */
  const HEROES = {
    arthur: { label: 'O Arthur', src: 'sprites/char_arthur.png' },
    malu: { label: 'A Malu', src: 'sprites/char_malu.png' },
    luiz: { label: 'O Luiz', src: 'sprites/char_luiz.png' },
    renata: { label: 'A Renata', src: 'sprites/char_renata.png' }
  };
  let HERO_ID = 'arthur';
  try { HERO_ID = localStorage.getItem('bn_char_v1') || 'arthur'; } catch (e) {}
  if (!HEROES[HERO_ID]) HERO_ID = 'arthur';
  const HERO = HEROES[HERO_ID];
  function heroText(s) { return String(s).replace(/\{HERO\}/g, HERO.label); }
  function addCoins(n) {
    try {
      const m = JSON.parse(localStorage.getItem('bn_coins_v1') || '{}') || {};
      m[HERO_ID] = (Number(m[HERO_ID]) || 0) + n;
      localStorage.setItem('bn_coins_v1', JSON.stringify(m));
    } catch (e) {}
  }

  /* ---------- tiles spritesheet ---------- */
  const T = {
    G: [0, 0], g: [1, 0], S: [2, 0], B: [3, 0], '?1': [4, 0], '?2': [5, 0], U: [6, 0],
    c0: [7, 0], c1: [8, 0], e0: [9, 0], e1: [10, 0], mush: [11, 0], star: [12, 0],
    pole: [13, 0], flag: [14, 0], ball: [15, 0], '[': [0, 1], ']': [1, 1], '{': [2, 1], '}': [3, 1]
  };
  const SOLID = new Set(['G', 'g', 'S', 'B', '?', 'U', '[', ']', '{', '}']);

  /* ---------- imagens ---------- */
  const IMGS = {};
  const LAYERS = ['far', 'mid', 'near'];
  const FX = {
    collect: { file: 'fx/art_fx_collect.png', cell: 32, frames: 7, dur: 0.38 },
    dust: { file: 'fx/art_fx_dust.png', cell: 32, frames: 8, dur: 0.32 },
    hit: { file: 'fx/art_fx_hit.png', cell: 40, frames: 7, dur: 0.34 },
    pop: { file: 'fx/art_fx_pop.png', cell: 48, frames: 12, dur: 0.5 },
    splash: { file: 'fx/art_fx_splash.png', cell: 32, frames: 8, dur: 0.4 }
  };
  const LOAD = ['tiles.png'];
  for (const s of SCENES) for (const l of LAYERS) LOAD.push('bg_' + s.theme + '_' + l + '.png');
  for (const k in HEROES) LOAD.push(HEROES[k].src.replace('assets/', ''));
  for (const k in FX) LOAD.push(FX[k].file);
  for (const f of LOAD) { const im = new Image(); im.src = 'assets/' + f; IMGS[f] = im; }
  let fxList = [];
  function spawnFx(name, x, y) {
    const meta = FX[name]; if (meta) fxList.push({ meta, x, y, t: 0 });
  }
  function tile(name, dx, dy, oy) {
    const sheet = IMGS['tiles.png'];
    if (!sheet || !sheet.naturalWidth) return;
    const t = T[name] || T.G;
    ctx.drawImage(IMGS['tiles.png'], t[0] * 16, t[1] * 16, 16, 16, dx, dy + (oy || 0), 16, 16);
  }

  /* ---------- DOM ---------- */
  const $ = id => document.getElementById(id);
  const overlayTitle = $('overlay-title'), overlayStory = $('overlay-story'), overlayEnd = $('overlay-end');
  const storyTitle = $('story-title'), storyText = $('story-text'), endText = $('end-text');
  const hud = $('hud'), hudScene = $('hud-scene'), hudStars = $('hud-stars'), touchControls = $('touch-controls');

  /* ---------- escala do canvas (pixelado, 16:9) ---------- */
  function resize() {
    const s = Math.min(window.innerWidth / VW, window.innerHeight / VH);
    const w = Math.floor(VW * s), h = Math.floor(VH * s);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    canvas.style.left = Math.floor((window.innerWidth - w) / 2) + 'px';
    canvas.style.top = Math.floor((window.innerHeight - h) / 2) + 'px';
  }
  window.addEventListener('resize', resize);
  resize();

  /* ---------- áudio ---------- */
  let actx = null;
  function ensureAudio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
    if (actx && actx.state === 'suspended') actx.resume();
  }
  function beep(freq, dur, type, vol, delay) {
    if (!actx) return;
    const t0 = actx.currentTime + (delay || 0);
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(vol || 0.04, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(actx.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  const WAVS = {};
  for (const n of ['coin', 'jump', 'land', 'hurt', 'powerup', 'explosion', 'blip', 'shoot', 'dash']) WAVS[n] = new Audio('assets/sfx/' + n + '.wav');
  function playWav(n, vol) {
    const a = WAVS[n]; if (!a) return;
    try { const c = a.cloneNode(); c.volume = vol == null ? 0.5 : vol; c.play().catch(() => {}); } catch (e) {}
  }
  const VOICES = {};
  for (let i = 0; i < SCENES.length; i++) VOICES['v' + i] = new Audio('assets/voice/v' + i + '.mp3');
  VOICES.win = new Audio('assets/voice/win.mp3');
  VOICES.ops = new Audio('assets/voice/ops.mp3');
  let lastVoice = null;
  function playVoice(n) {
    const a = VOICES[n]; if (!a) return;
    try { if (lastVoice && lastVoice !== a) lastVoice.pause(); lastVoice = a; a.currentTime = 0; a.volume = 0.9; a.play().catch(() => {}); } catch (e) {}
  }
  const sfx = {
    jump() { playWav('jump', 0.5); },
    spin() { playWav('dash', 0.45); },
    coin() { playWav('coin', 0.45); },
    stomp() { playWav('blip', 0.5); },
    bump() { playWav('blip', 0.35); },
    power() { playWav('powerup', 0.5); },
    star() { playWav('powerup', 0.55); },
    hurt() { playWav('hurt', 0.55); },
    die() { playWav('explosion', 0.5); },
    clear() { playWav('shoot', 0.5); }
  };

  /* ---------- RNG determinístico ---------- */
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- estado ---------- */
  let sceneIndex = 0, scene = null, level = null;
  let player = null, cam = 0, mode = 'title';
  let t = 0, totalStars = 0, coinCount = 0, runCoins = 0;
  const takenStars = new Set();      // ids de estrelas já pegas nesta partida
  let flagT = 0, clearT = 0, deadT = 0, popups = [];
  const keys = { left: false, right: false, jump: false, run: false };
  let jumpQueued = false, pJump = false, pRun = false, jumpBufT = 0;

  function makeLevel(idx) {
    const sc = SCENES[idx];
    const rnd = rng(4200 + idx * 131);
    const cols = sc.cols;
    const map = [];
    for (let r = 0; r < ROWS; r++) map.push(new Array(cols).fill(' '));
    for (let c = 0; c < cols; c++) { map[GROUND_ROW][c] = 'G'; for (let r = GROUND_ROW + 1; r < ROWS; r++) map[r][c] = 'g'; }

    const coins = [], enemies = [], items = [], particles = [];
    const blockItem = {};
    const isPipe = cc => { for (let r = 0; r < ROWS; r++) if ('[]{}'.includes(map[r][cc])) return true; return false; };

    // canos
    let c = 13 + Math.floor(rnd() * 5);
    while (c < cols - 14) {
      const h = 2;
      const top = GROUND_ROW - h;
      map[top][c] = '['; map[top][c + 1] = ']';
      for (let r = top + 1; r < GROUND_ROW; r++) { map[r][c] = '{'; map[r][c + 1] = '}'; }
      c += 15 + Math.floor(rnd() * 9);
    }

    // blocos, moedas, plataformas
    c = 7;
    let qCount = 0;
    while (c < cols - 9) {
      const kind = rnd();
      if (kind < 0.46) {
        const len = 3 + Math.floor(rnd() * 3), row = 8;
        for (let k = 0; k < len; k++) {
          const cc = c + k; if (cc >= cols - 2) continue;
          if (isPipe(cc) || isPipe(cc - 1) || isPipe(cc + 1) || isPipe(cc + 2)) continue;
          if (rnd() < 0.5) { map[row][cc] = '?'; qCount++; blockItem[cc + ',' + row] = (rnd() < 0.4) ? 'mush' : (rnd() < 0.3 ? 'star' : 'coin'); }
          else map[row][cc] = 'B';
        }
        c += len + 5 + Math.floor(rnd() * 4);
      } else if (kind < 0.76) {
        const n = 4 + Math.floor(rnd() * 3);
        for (let k = 0; k < n; k++) {
          const cc = c + k; if (cc >= cols - 3) break;
          coins.push({ x: cc * TILE + 2, y: (GROUND_ROW - 4) * TILE - Math.round(Math.sin(k / (n - 1) * Math.PI) * 16), taken: false });
        }
        c += n + 7 + Math.floor(rnd() * 4);
      } else {
        const len = 3 + Math.floor(rnd() * 2);
        for (let k = 0; k < len; k++) { const cc = c + k; if (cc < cols - 3 && !isPipe(cc) && !isPipe(cc + 1)) map[10][cc] = 'S'; }
        c += len + 7 + Math.floor(rnd() * 5);
      }
    }
    if (qCount === 0) { const qc = 10; map[8][qc] = '?'; blockItem[qc + ',8'] = 'mush'; }

    // inimigos
    const nEn = 3 + (idx % 3);
    for (let i = 0; i < nEn; i++) {
      let ec = 18 + i * Math.floor((cols - 30) / nEn) + Math.floor(rnd() * 6);
      if (ec > cols - 9) break;
      while (isPipe(ec)) ec++;
      enemies.push({ x: ec * TILE, y: (GROUND_ROW - 1) * TILE + 2, vx: -40, vy: 0, w: 14, h: 14, dead: 0, onG: false });
    }

    // estrelas especiais
    const stars = [];
    for (let k = 0; k < sc.stars; k++) {
      const cc = Math.round(cols * (0.24 + k * (0.5 / Math.max(1, sc.stars - 1 || 1))));
      const row = 7;
      for (let rr = 8; rr <= 10; rr++) if (map[rr][cc] && map[rr][cc] !== 'g' && map[rr][cc] !== 'G') map[rr][cc] = ' ';
      stars.push({ id: idx + ':' + k, x: cc * TILE + 2, y: row * TILE + 2, taken: takenStars.has(idx + ':' + k), bob: k * 1.7 });
    }

    // meta (mastro)
    const goalCol = cols - 5;
    const goal = { col: goalCol, x: goalCol * TILE + 6, top: (GROUND_ROW - 8) * TILE, flagY: (GROUND_ROW - 8) * TILE + 6, y: (GROUND_ROW - 8) * TILE + 6, down: false };

    return { map, cols, coins, enemies, items, particles, blockItem, stars, goal, bumps: [] };
  }

  function loadScene(i) {
    sceneIndex = i; scene = SCENES[i];
    level = makeLevel(i);
    player = {
      x: 2 * TILE, y: GROUND_Y - 18, w: 12, h: 18, vx: 0, vy: 0, onGround: true, face: 1,
      big: false, invuln: 1.2, starT: 0, spin: false, spinA: 0, animT: 0, skid: false, dead: false, jumping: false
    };
    cam = 0; flagT = 0; clearT = 0; deadT = 0; popups = [];
    keys.left = keys.right = keys.jump = keys.run = false;
    jumpQueued = false; pJump = false; pRun = false; jumpBufT = 0;
  }
  function updateHud() {
    hudScene.textContent = 'Cena ' + (sceneIndex + 1) + ' de ' + SCENES.length;
    hudStars.textContent = '● ' + coinCount + '  ⭐ ' + totalStars + '/' + TOTAL_STARS;
  }
  function show(el) { el.classList.remove('hidden'); }
  function hide(el) { el.classList.add('hidden'); }

  function startScene(i) {
    loadScene(i); updateHud();
    mode = 'story';
    storyTitle.textContent = scene.title;
    storyText.textContent = heroText(scene.intro);
    playVoice('v' + i);
    hide(overlayTitle); hide(overlayEnd); hide(hud); show(overlayStory);
  }
  function beginPlay() {
    hide(overlayStory); show(hud); updateHud(); mode = 'play';
  }
  function endGame() {
    mode = 'end'; hide(hud);
    endText.textContent = heroText('{HERO} achou o presente, ' + totalStars + ' de ' + TOTAL_STARS + ' estrelas mágicas e ' + coinCount + ' moedas pelo caminho. A magia do Natal voltou para a casa da família!');
    addCoins(10);
    show(overlayEnd);
    playVoice('win');
    [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.16, 'triangle', 0.06, i * 0.14));
  }
  function onSceneEnd() {
    sfx.clear();
    if (sceneIndex < SCENES.length - 1) startScene(sceneIndex + 1); else endGame();
  }

  /* ---------- tiles ---------- */
  function tileAt(tx, ty) {
    if (tx < 0 || tx >= level.cols) return 'G';
    if (ty < 0 || ty >= ROWS) return ' ';
    return level.map[ty][tx];
  }
  function solidAt(tx, ty) {
    if (ty >= ROWS) return false;
    if (tx < 0 || tx >= level.cols) return true;
    if (ty < 0) return false;
    return SOLID.has(level.map[ty][tx]);
  }

  function bumpBlock(tx, ty) { level.bumps.push({ tx, ty, t: 0 }); }
  function addPopup(x, y, txt) { popups.push({ x, y, txt, t: 0 }); }
  function spawnParticles(x, y, col) {
    for (let i = 0; i < 4; i++) {
      level.particles.push({ x, y, vx: (i % 2 ? 1 : -1) * (30 + (i * 17) % 30), vy: -90 - (i * 23) % 50, t: 0, col });
    }
  }
  function hitBlock(tx, ty) {
    const ch = level.map[ty][tx];
    if (ch !== '?') return;
    const kind = level.blockItem[tx + ',' + ty] || 'coin';
    level.map[ty][tx] = 'U';
    bumpBlock(tx, ty);
    if (kind === 'coin') {
      coinCount++; runCoins++; updateHud();
      addPopup(tx * TILE + 4, ty * TILE - 6, '+1');
      sfx.coin();
    } else if (kind === 'mush') {
      level.items.push({ kind: 'mush', x: tx * TILE + 1, y: ty * TILE, w: 14, h: 14, vx: 46, vy: 0, onG: false, rise: 12, t: 0 });
      sfx.bump();
    } else {
      level.items.push({ kind: 'star', x: tx * TILE + 1, y: ty * TILE, w: 14, h: 14, vx: 62, vy: -120, onG: false, rise: 12, t: 0 });
      sfx.bump();
    }
  }
  function hitBrick(tx, ty) {
    if (player.big || player.spin) {
      level.map[ty][tx] = ' ';
      spawnParticles(tx * TILE + 8, ty * TILE + 8, '#e8f2ff');
      coinCount++; runCoins++; updateHud();
      sfx.bump(); sfx.coin();
    } else { bumpBlock(tx, ty); sfx.bump(); }
  }

  /* ---------- colisão AABB com tiles ---------- */
  function moveX(e, dx) {
    e.x += dx;
    const ty0 = Math.floor((e.y + 2) / TILE), ty1 = Math.floor((e.y + e.h - 1) / TILE);
    if (dx > 0) {
      const tx = Math.floor((e.x + e.w - 1) / TILE);
      for (let ty = ty0; ty <= ty1; ty++) if (solidAt(tx, ty)) { e.x = tx * TILE - e.w; e.vx = 0; return true; }
    } else if (dx < 0) {
      const tx = Math.floor(e.x / TILE);
      for (let ty = ty0; ty <= ty1; ty++) if (solidAt(tx, ty)) { e.x = (tx + 1) * TILE; e.vx = 0; return true; }
    }
    return false;
  }
  function moveY(e, dy, isPlayer) {
    e.y += dy;
    const tx0 = Math.floor((e.x + 1) / TILE), tx1 = Math.floor((e.x + e.w - 2) / TILE);
    if (dy > 0) {
      const ty = Math.floor((e.y + e.h - 1) / TILE);
      for (let tx = tx0; tx <= tx1; tx++) if (solidAt(tx, ty)) {
        e.y = ty * TILE - e.h; e.vy = 0; e.onG = true;
        if (isPlayer) { e.onGround = true; landPlayer(); }
        return true;
      }
    } else if (dy < 0) {
      const ty = Math.floor(e.y / TILE);
      for (let tx = tx0; tx <= tx1; tx++) {
        const ch = tileAt(tx, ty);
        if (SOLID.has(ch)) {
          e.y = (ty + 1) * TILE; e.vy = 0;
          if (isPlayer) { if (ch === '?') hitBlock(tx, ty); else if (ch === 'B') hitBrick(tx, ty); else bumpBlock(tx, ty); }
          return true;
        }
      }
    }
    return false;
  }
  function landPlayer() {
    const p = player;
    spawnFx('dust', p.x + p.w / 2, p.y + p.h);
    if (p.spin) {
      p.spin = false;
      if (keys.jump) { p.vy = -196; p.onGround = false; }
    }
    p.jumping = false;
  }

  /* ---------- dano / morte ---------- */
  function hurt() {
    const p = player;
    if (p.invuln > 0 || p.starT > 0 || p.dead || mode !== 'play') return;
    if (p.big) {
      p.big = false; p.y += (26 - 18); p.h = 18; p.invuln = 2.2;
      sfx.hurt();
    } else die();
  }
  function die() {
    const p = player;
    p.dead = true; p.vy = -380; p.vx = 0; p.spin = false; deadT = 0;
    sfx.die(); spawnFx('hit', p.x + p.w / 2, p.y + p.h / 2); playVoice('ops');
  }

  /* ---------- update ---------- */
  function update(dt) {
    const p = player;
    t += 0; // relógio global vem de fora
    if (p.dead) {
      deadT += dt;
      p.vy += GRAV * dt; p.y += p.vy * dt;
      if (deadT > 1.25) {
        const keepCoins = coinCount;
        loadScene(sceneIndex);
        coinCount = keepCoins; runCoins = keepCoins;
        updateHud();
      }
      return;
    }
    if (p.invuln > 0) p.invuln -= dt;
    if (p.starT > 0) p.starT -= dt;

    const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const maxSp = keys.run ? RUN_MAX : WALK_MAX;
    if (dir !== 0) {
      p.face = dir;
      const turning = p.vx * dir < -8;
      p.skid = p.onGround && turning;
      const a = p.onGround ? (turning ? SKID : ACCEL) : ACCEL * 0.75;
      p.vx += dir * a * dt;
      if (p.vx * dir > maxSp) p.vx = dir * maxSp;
    } else {
      p.skid = false;
      if (p.onGround) { const f = FRICTION * dt; if (p.vx > f) p.vx -= f; else if (p.vx < -f) p.vx += f; else p.vx = 0; }
    }

    // pulo (com buffer de 0,14 s para não perder o toque)
    if (jumpQueued) { jumpBufT = 0.14; jumpQueued = false; }
    if (jumpBufT > 0 && p.onGround) {
      p.vy = JUMP_V; p.onGround = false; p.jumping = true; p.spin = false;
      jumpBufT = 0; sfx.jump();
    }
    jumpBufT = Math.max(0, jumpBufT - dt);
    const runPressed = keys.run && !pRun;
    pRun = keys.run;
    if (runPressed && !p.onGround && !p.spin && !p.jumping) {
      p.spin = true; p.spinA = 0; sfx.spin();
      if (p.vy < -160) p.vy = -160;
    }
    if (!keys.jump && p.jumping && p.vy < JUMP_CUT) { p.vy = JUMP_CUT; p.jumping = false; }

    const g = GRAV * ((p.jumping && keys.jump && p.vy < 0) ? JUMP_HOLD : 1);
    p.vy += g * dt;
    if (p.vy > MAX_FALL) p.vy = MAX_FALL;

    if (p.spin) p.spinA += 13 * dt;

    // movimento e colisão
    p.onGround = false;
    moveX(p, p.vx * dt);
    moveY(p, p.vy * dt, true);
    // "gruda" no chão: se há tile sólido logo abaixo, considera em pé
    if (!p.onGround && p.vy >= 0) {
      const ty = Math.floor((p.y + p.h + 1) / TILE);
      const tx0 = Math.floor((p.x + 1) / TILE), tx1 = Math.floor((p.x + p.w - 2) / TILE);
      for (let tx = tx0; tx <= tx1; tx++) {
        if (solidAt(tx, ty)) { p.y = ty * TILE - p.h; p.vy = 0; p.onGround = true; landPlayer(); break; }
      }
    }
    if (p.y > VH + 24) die();
    if (p.onGround) { p.jumping = false; }
    if (p.onGround && Math.abs(p.vx) > 12) p.animT += dt; else if (p.onGround) p.animT = 0;

    // câmera
    const maxCam = level.cols * TILE - VW;
    cam = Math.max(0, Math.min(maxCam, p.x + p.w / 2 - VW * 0.42));

    // moedas
    for (const c of level.coins) {
      if (c.taken) continue;
      if (p.x < c.x + 12 && p.x + p.w > c.x && p.y < c.y + 14 && p.y + p.h > c.y) {
        c.taken = true; coinCount++; runCoins++; updateHud();
        spawnFx('collect', c.x + 6, c.y + 6); addPopup(c.x, c.y - 4, '+1'); sfx.coin();
      }
    }
    // estrelas
    for (const s of level.stars) {
      if (s.taken) continue;
      if (p.x < s.x + 14 && p.x + p.w > s.x && p.y < s.y + 14 && p.y + p.h > s.y) {
        s.taken = true; takenStars.add(s.id); totalStars++; updateHud();
        spawnFx('pop', s.x + 7, s.y + 7); addPopup(s.x, s.y - 4, '★'); sfx.star();
      }
    }

    // inimigos
    for (const e of level.enemies) {
      if (e.dead) { e.dead += dt; continue; }
      if (!onScreen(e)) continue;
      e.vy += GRAV * 0.85 * dt;
      if (e.vy > MAX_FALL) e.vy = MAX_FALL;
      e.onG = false;
      moveY(e, e.vy * dt, false);
      if (moveX(e, e.vx * dt)) e.vx = -e.vx;
      // vira na borda
      if (e.onG) {
        const aheadX = e.vx > 0 ? e.x + e.w + 1 : e.x - 1;
        if (!solidAt(Math.floor(aheadX / TILE), Math.floor((e.y + e.h + 1) / TILE))) e.vx = -e.vx;
      }
      if (e.y > VH + 30) { e.dead = 99; continue; }

      // colisão com jogador
      if (p.dead) continue;
      if (p.x < e.x + e.w && p.x + p.w > e.x && p.y < e.y + e.h && p.y + p.h > e.y) {
        if (p.starT > 0) { e.dead = 0.001; addPopup(e.x, e.y - 4, '+1'); coinCount++; runCoins++; updateHud(); sfx.stomp(); spawnFx('hit', e.x + 7, e.y + 7); }
        else if (p.vy > 30 && p.y + p.h - e.y < 10) {
          e.dead = 0.001;
          p.vy = keys.jump ? -330 : -235;
          p.onGround = false; p.jumping = false;
          coinCount++; runCoins++; updateHud();
          addPopup(e.x, e.y - 6, '+1'); sfx.stomp(); spawnFx('hit', e.x + 7, e.y + 7);
        } else if (p.spin) {
          e.dead = 0.001; p.vy = -220; p.onGround = false;
          addPopup(e.x, e.y - 6, '+1'); coinCount++; runCoins++; updateHud(); sfx.stomp(); spawnFx('hit', e.x + 7, e.y + 7);
        } else hurt();
      }
    }

    // itens (cogumelo / estrela de poder)
    for (const it of level.items) {
      if (it.done) continue;
      it.t += dt;
      if (it.rise > 0) {
        const step = Math.min(it.rise, 28 * dt);
        it.y -= step; it.rise -= step;
      } else {
        it.vy += GRAV * 0.9 * dt;
        it.onG = false;
        moveY(it, (it.vy + (it.kind === 'star' ? 0 : 0)) * dt, false);
        if (it.kind === 'star' && it.onG) { it.vy = -260; it.onG = false; }
        if (moveX(it, it.vx * dt)) it.vx = -it.vx;
      }
      if (p.x < it.x + it.w && p.x + p.w > it.x && p.y < it.y + it.h && p.y + p.h > it.y) {
        it.done = true;
        if (it.kind === 'mush') {
          if (!p.big) { p.big = true; p.y -= (26 - 18); p.h = 26; }
          sfx.power();
        } else {
          p.starT = 8; sfx.star();
        }
        spawnFx('pop', it.x + 7, it.y + 7); addPopup(it.x, it.y - 6, it.kind === 'mush' ? '!' : '★');
      }
      if (it.y > VH + 30) it.done = true;
    }
    level.items = level.items.filter(i => !i.done);

    // blocos (animação de bump)
    for (const b of level.bumps) b.t += dt;
    level.bumps = level.bumps.filter(b => b.t < 0.2);
    // partículas
    for (const q of level.particles) { q.t += dt; q.vy += GRAV * 0.7 * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
    level.particles = level.particles.filter(q => q.t < 0.7);
    for (const q of fxList) q.t += dt;
    fxList = fxList.filter(q => q.t < q.meta.dur);
    for (const s of popups) s.t += dt;
    popups = popups.filter(s => s.t < 0.7);

    // meta
    const goal = level.goal;
    if (!goal.down && p.x + p.w > goal.x - 3) {
      goal.down = true; mode = 'clear'; clearT = 0;
      sfx.clear();
    }
  }
  function onScreen(e) { return e.x + e.w > cam - 40 && e.x < cam + VW + 40; }

  /* ---------- desenho ---------- */
  function frameBegin() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0b1430';
    ctx.fillRect(0, 0, VW, VH);
  }

  function bumpOffset(tx, ty) {
    for (const b of level.bumps) if (b.tx === tx && b.ty === ty) return -Math.round(Math.sin(Math.min(1, b.t / 0.2) * Math.PI) * 5);
    return 0;
  }

  function drawLayer(name, f) {
    const img = IMGS[name];
    if (!img || !img.naturalWidth) return;
    let x = -Math.round((cam * f) % VW);
    if (x > 0) x -= VW;
    ctx.drawImage(img, x, 0);
    ctx.drawImage(img, x + VW, 0);
  }
  function drawSnow() {
    for (let i = 0; i < 44; i++) {
      const sx = (i * 113 + t * (16 + (i % 5) * 7)) % (VW + 12) - 6;
      const sy = (i * 61 + t * (24 + (i % 3) * 9) + Math.sin(t * 1.6 + i) * 6) % (VH + 8) - 4;
      ctx.globalAlpha = (i % 3 === 0) ? 0.7 : 0.4;
      ctx.fillStyle = '#f4f4f4';
      const sz = (i % 4 === 0) ? 2 : 1;
      ctx.fillRect(Math.round(sx), Math.round(sy), sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    frameBegin();
    const camR = Math.round(cam);
    // fundo em camadas com parallax
    const bgFar = IMGS['bg_' + scene.theme + '_far.png'];
    if (bgFar && bgFar.naturalWidth) {
      drawLayer('bg_' + scene.theme + '_far.png', 0.03);
      drawLayer('bg_' + scene.theme + '_mid.png', 0.16);
      drawLayer('bg_' + scene.theme + '_near.png', 0.34);
      drawSnow();
    } else { const g = ctx.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, scene.sky[0]); g.addColorStop(1, scene.sky[1]); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH); }

    // tiles
    const c0 = Math.max(0, Math.floor(camR / TILE) - 1), c1 = Math.min(level.cols - 1, Math.floor((camR + VW) / TILE) + 1);
    const qFrame = (Math.floor(t * 3.5) % 2) === 0 ? '?1' : '?2';
    for (let ty = 0; ty < ROWS; ty++) {
      for (let tx = c0; tx <= c1; tx++) {
        const ch = level.map[ty][tx];
        if (ch === ' ') continue;
        tile(ch === '?' ? qFrame : ch, tx * TILE - camR, ty * TILE, bumpOffset(tx, ty));
      }
    }

    // meta: mastro + bandeira
    const goal = level.goal;
    for (let ty = Math.floor(goal.top / TILE); ty < GROUND_ROW; ty++) tile('pole', goal.col * TILE - camR, ty * TILE, 0);
    if (goal.down) flagT = Math.min(1, flagT + 0.05);
    const fy = Math.round(goal.y + (GROUND_ROW * TILE - 24 - goal.y) * flagT);
    tile('flag', goal.col * TILE - camR - 14, fy, 0);
    tile('ball', goal.col * TILE - camR, goal.top - 10, 0);

    // moedas
    const cf = (Math.floor(t * 6) % 2) === 0 ? 'c0' : 'c1';
    for (const c of level.coins) {
      if (c.taken) continue;
      if (c.x - camR < -16 || c.x - camR > VW + 16) continue;
      tile(cf, Math.round(c.x - camR), Math.round(c.y), 0);
    }
    // estrelas
    for (const s of level.stars) {
      if (s.taken) continue;
      if (s.x - camR < -16 || s.x - camR > VW + 16) continue;
      tile('star', Math.round(s.x - camR), Math.round(s.y + Math.sin(t * 3 + s.bob) * 2), 0);
    }
    // itens
    for (const it of level.items) {
      tile(it.kind === 'mush' ? 'mush' : 'star', Math.round(it.x - camR), Math.round(it.y), 0);
    }
    // inimigos
    const ef = (Math.floor(t * 6) % 2) === 0 ? 'e0' : 'e1';
    for (const e of level.enemies) {
      if (e.dead > 0.001 || e.dead === 99) continue;
      if (!onScreen(e)) continue;
      if (e.dead === 0.001) { tile('U', Math.round(e.x - camR), Math.round(e.y - 2), 0); continue; }
      tile(ef, Math.round(e.x - camR - 1), Math.round(e.y - 2), 0);
    }
    // partículas
    for (const q of level.particles) { ctx.fillStyle = q.col; ctx.fillRect(Math.round(q.x - camR), Math.round(q.y), 3, 3); }
    for (const q of fxList) {
      const meta = q.meta, img = IMGS[meta.file];
      if (!img || !img.naturalWidth) continue;
      const f = Math.min(meta.frames - 1, Math.floor(q.t / meta.dur * meta.frames));
      const sz = Math.round(meta.cell * 0.85);
      ctx.drawImage(img, f * meta.cell, 0, meta.cell, meta.cell, Math.round(q.x - camR - sz / 2), Math.round(q.y - sz / 2), sz, sz);
    }

    // jogador
    drawPlayer(camR);

    // popups
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    for (const s of popups) {
      ctx.globalAlpha = Math.max(0, 1 - s.t / 0.7);
      ctx.fillStyle = '#0b1030'; ctx.fillText(s.txt, Math.round(s.x - camR) + 1, Math.round(s.y - s.t * 22) + 1);
      ctx.fillStyle = '#ffe066'; ctx.fillText(s.txt, Math.round(s.x - camR), Math.round(s.y - s.t * 22));
    }
    ctx.globalAlpha = 1;

    // texto de "fase limpa"
    if (mode === 'clear') {
      ctx.fillStyle = 'rgba(8,14,40,0.35)'; ctx.fillRect(0, 0, VW, VH);
      ctx.font = 'bold 16px monospace'; ctx.textAlign = 'center';
      ctx.fillStyle = '#0b1030'; ctx.fillText('FASE LIMPA!', VW / 2 + 2, 110 + 2);
      ctx.fillStyle = '#ffe066'; ctx.fillText('FASE LIMPA!', VW / 2, 110);
      ctx.font = 'bold 9px monospace'; ctx.fillStyle = '#ffffff';
      ctx.fillText('⭐ ' + totalStars + '/' + TOTAL_STARS + '   ● ' + coinCount, VW / 2, 128);
    }
  }

  function drawPlayer(camR) {
    const p = player;
    const spr = IMGS[HERO.src.replace('assets/', '')];
    const bigH = p.big ? 34 : 24;
    const moving = p.onGround && Math.abs(p.vx) > 14;
    const bob = moving ? (Math.floor(p.animT * 12) % 2 === 0 ? 0 : -1) : 0;
    const flick = p.invuln > 0 && (Math.floor(t * 18) % 2 === 0);
    const cx = Math.round(p.x + p.w / 2 - camR), fy = Math.round(p.y + p.h);

    // sombra
    if (!p.dead) {
      ctx.fillStyle = 'rgba(10,18,48,0.30)';
      ctx.beginPath(); ctx.ellipse(cx, fy - 1, 9, 2, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save();
    ctx.globalAlpha = flick ? 0.35 : 1;
    ctx.translate(cx, fy + bob);
    if (p.dead) ctx.rotate(Math.min(3.14, deadT * 4));
    else if (p.spin) ctx.rotate(p.spinA);
    else if (p.skid) ctx.rotate(p.face * -0.14);
    else if (!p.onGround) ctx.rotate(p.face * (p.vy < 0 ? 0.08 : -0.06));
    if (p.face < 0) ctx.scale(-1, 1);
    if (spr && spr.naturalWidth) {
      const cw = 26, ch = 32;
      let fr = 0;
      if (!p.onGround) fr = 4;
      else if (moving) fr = 2 + (Math.floor(p.animT * 11) % 2);
      else fr = (Math.floor(t * 2.4) % 2);
      fr = Math.min(4, fr);
      const w = Math.round(bigH * cw / ch);
      ctx.drawImage(spr, fr * cw, 0, cw, ch, Math.round(-w / 2), -bigH, w, bigH);
    } else {
      ctx.fillStyle = '#f6ead4'; ctx.fillRect(-6, -bigH, 12, bigH);
    }
    ctx.restore();

    // brilho de estrela (invencível)
    if (p.starT > 0) {
      ctx.fillStyle = (Math.floor(t * 12) % 2) ? '#fff6a0' : '#9be7ff';
      for (let i = 0; i < 3; i++) {
        const a = t * 9 + i * 2.1;
        ctx.fillRect(Math.round(cx + Math.cos(a) * 12), Math.round(fy - bigH / 2 + Math.sin(a) * 12), 2, 2);
      }
    }
  }

  /* ---------- loop ---------- */
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, Math.max(0.001, (now - last) / 1000));
    last = now;
    t += dt;

    if (mode === 'play') update(dt);
    else if (mode === 'clear') {
      flagT = Math.min(1, flagT + dt * 1.6);
      level.goal.flagY += (GROUND_ROW * TILE - 24 - level.goal.flagY) * 0.15;
      clearT += dt;
      if (clearT > 1.15 && !level.goal.went) { level.goal.went = true; onSceneEnd(); }
    } else if (mode === 'title' || mode === 'story' || mode === 'end') {
      if (player) { cam = 0; }
    }
    if (scene && level) render();
    requestAnimationFrame(frame);
  }

  /* ---------- input ---------- */
  window.addEventListener('keydown', e => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space', 'KeyA', 'KeyD', 'KeyW', 'ShiftLeft', 'ShiftRight', 'KeyX'].includes(e.code)) e.preventDefault();
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { if (!e.repeat) jumpQueued = true; keys.jump = true; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyX') keys.run = true;
    if ((e.code === 'Enter' || e.code === 'Space') && mode === 'story') beginPlay();
    if (e.code === 'Enter' && mode === 'title') { ensureAudio(); startScene(0); }
  });
  window.addEventListener('keyup', e => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') keys.jump = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyX') keys.run = false;
  });

  let touchDetected = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
  if (!touchDetected) window.addEventListener('touchstart', () => { touchDetected = true; }, { passive: true, once: true });

  function bindHold(el, onDown, onUp) {
    const down = e => { e.preventDefault(); onDown(); };
    const end = e => { e.preventDefault(); if (onUp) onUp(); };
    if ('PointerEvent' in window) {
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('pointerleave', end);
    } else {
      el.addEventListener('touchstart', down, { passive: false });
      el.addEventListener('touchend', end, { passive: false });
      el.addEventListener('touchcancel', end, { passive: false });
      el.addEventListener('mousedown', down);
      el.addEventListener('mouseup', end);
      el.addEventListener('mouseleave', end);
    }
  }
  bindHold($('tc-left'), () => { keys.left = true; }, () => { keys.left = false; });
  bindHold($('tc-right'), () => { keys.right = true; }, () => { keys.right = false; });
  bindHold($('tc-jump'), () => { jumpQueued = true; keys.jump = true; }, () => { keys.jump = false; });
  bindHold($('tc-run'), () => { keys.run = true; }, () => { keys.run = false; });

  /* ---------- botões ---------- */
  $('btn-start').addEventListener('click', () => { ensureAudio(); startScene(0); });
  $('btn-continue').addEventListener('click', () => { ensureAudio(); beginPlay(); });
  $('btn-again').addEventListener('click', () => {
    ensureAudio(); totalStars = 0; takenStars.clear(); coinCount = 0; runCoins = 0;
    startScene(0);
  });

  /* ---------- inicialização ---------- */
  loadScene(0);
  updateHud();
  hudScene.textContent = 'Cena 1 de ' + SCENES.length;
  const th = document.getElementById('title-hint');
  if (th) th.innerHTML = 'Ajude ' + HERO.label.replace(/^./, c => c.toLowerCase()) + ' a encontrar o presente de Natal<br>que sumiu na neve.';
  const coarse = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || touchDetected;
  setInterval(() => {
    if (mode === 'play' && (coarse || touchDetected)) show(touchControls); else hide(touchControls);
  }, 150);

  window.__DBG = () => ({ x: Math.round(player.x), y: Math.round(player.y), vy: Math.round(player.vy), og: player.onGround, mode, big: player.big, cam: Math.round(cam), coins: coinCount, stars: totalStars });

  requestAnimationFrame(frame);
})();
