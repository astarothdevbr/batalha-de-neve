'use strict';
(() => {
  /* ============================================================
     Batalha de Neve — cliente online (1v1 até 4 jogadores)
     Personagens: Arthur, Malu, Luiz, Renata. Canvas 2D.
     ============================================================ */

  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const $ = id => document.getElementById(id);

  /* ---------- Mundo (espelha server.js) ---------- */
  const W = 960, H = 540, GROUND_Y = 448;
  const PAL = { ink: '#1a1c2c', plum: '#5d275d', red: '#b13e53', orange: '#ef7d57', gold: '#ffcd75', lime: '#a7f070', green: '#38b764', teal: '#257179', navy: '#29366f', blue: '#3b5dc9', sky: '#41a6f6', cyan: '#73eff7', white: '#f4f4f4', gray: '#94b0c2', slate: '#566c86', dark: '#333c57' };
  const GRAV = 2300, JUMP_V = -880, SPEED = 320, HERO_W = 64;
  const ARENA_W = 3200;
  const MAX_HP = 100, TARGET_POINTS = 5, MATCH_TIME = 90;

  const CHARS = [
    { id: 'arthur', name: 'Arthur', kind: 'kid', color: '#d9412f', coat: '#d9412f', hat: '#fff3d6', scarf: '#2f6fd0', hair: '#b5824f', skin: '#f4c9a1', boots: '#3a2a1c', mitten: '#fff3d6', pom: '#fff3d6', braid: false },
    { id: 'malu', name: 'Malu', kind: 'kid', color: '#2e9e6b', coat: '#2e9e6b', hat: '#ffd166', scarf: '#ffd166', hair: '#b5824f', skin: '#f4c9a1', boots: '#3a2a1c', mitten: '#ffd166', pom: '#fff3d6', braid: false },
    { id: 'luiz', name: 'Luiz', kind: 'kid', color: '#2f6fd0', coat: '#2f6fd0', hat: '#ffd166', scarf: '#ffd166', hair: '#5a3a22', skin: '#f4c9a1', boots: '#3a2a1c', mitten: '#ffd166', pom: '#fff3d6', braid: false },
    { id: 'renata', name: 'Renata', kind: 'kid', color: '#ff86b3', coat: '#ff86b3', hat: '#ffffff', scarf: '#b58cff', hair: '#7a4a2a', skin: '#f4c9a1', boots: '#5a3a6a', mitten: '#b58cff', pom: '#ff86b3', braid: true }
  ];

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

  const SPAWNS = [120, 3016, 640, 2496];

  /* ---------- Estado local ---------- */
  let ws = null, pendingCb = null;
  let mySlot = -1, isHost = false, roomCode = null;
  let myChar = 0, mySkin = 0;
  let state = null, prevState = null;
  let view = '';
  let cam = 0, t = 0, animT = 0, last = performance.now();
  let awardDone = false;
  const disp = [{ x: SPAWNS[0], y: GROUND_Y }, { x: SPAWNS[1], y: GROUND_Y }, { x: SPAWNS[2], y: GROUND_Y }, { x: SPAWNS[3], y: GROUND_Y }];

  const keys = { l: false, r: false };
  let jumpPend = false, shootDown = false;

  /* ---------- DOM ---------- */
  const overlayMenu = $('overlay-menu'), overlayLobby = $('overlay-lobby'), overlayEnd = $('overlay-end');
  const hud = $('hud'), bannerEl = $('banner'), touchControls = $('touch-controls');
  const picker = $('picker'), menuMsg = $('menu-msg'), codeInput = $('code-input');
  const lobbyCode = $('lobby-code'), lobbyList = $('lobby-list'), lobbyMsg = $('lobby-msg');
  const lobbyHint = $('lobby-hint'), btnStart = $('btn-start');
  const endTitle = $('end-title'), endScore = $('end-score'), endCoins = $('end-coins'), endHint = $('end-hint');
  const hudTime = $('hud-time');

  /* ---------- localStorage ---------- */
  const K_COINS = 'bn_coins_v1', K_CHAR = 'bn_char_v1', K_EQUIP = 'bn_equip_v1', K_OWNED = 'bn_owned_v1';
  function readObj(k) { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
  function saveObj(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function initChar() {
    let id = 'arthur';
    try { id = localStorage.getItem(K_CHAR) || 'arthur'; } catch (e) {}
    const i = CHARS.findIndex(c => c.id === id);
    myChar = i < 0 ? 0 : i;
    mySkin = Number(readObj(K_EQUIP)[CHARS[myChar].id]) || 0;
    if (mySkin < 0 || mySkin > 3) mySkin = 0;
  }
  function addCoins(charId, n) {
    const m = readObj(K_COINS);
    m[charId] = (Number(m[charId]) || 0) + n;
    saveObj(K_COINS, m);
    return m[charId];
  }

  /* ---------- Canvas ---------- */
  let dpr = 1;
  const PIX = 3; // tamanho do "pixel" na tela (visual 16-bit, chunky)
  function resize() {
    dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const vv = window.visualViewport;
    const vw = (vv && vv.width) || window.innerWidth;
    const vh = (vv && vv.height) || window.innerHeight;
    canvas.width = Math.max(320, Math.round(vw * dpr / PIX));
    canvas.height = Math.max(180, Math.round(vh * dpr / PIX));
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  resize();

  /* ---------- Áudio ---------- */
  let actx = null;
  function ensureAudio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
    if (actx && actx.state === 'suspended') actx.resume();
  }
  function beep(freq, dur, type, vol, delay) {
    if (!actx) return;
    const t0 = actx.currentTime + (delay || 0);
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(vol || 0.05, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(actx.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }

  /* ---------- sons (WAV do Hero) e vozes ---------- */
  const WAVS = {};
  for (const n of ['coin', 'jump', 'land', 'hurt', 'powerup', 'explosion', 'blip', 'shoot', 'dash']) WAVS[n] = new Audio('assets/sfx/' + n + '.wav');
  function playWav(n, vol) {
    const a = WAVS[n]; if (!a) return;
    try { const c = a.cloneNode(); c.volume = vol == null ? 0.5 : vol; c.play().catch(() => {}); } catch (e) {}
  }
  const VOICES = {};
  for (const n of ['v_room', 'v_go', 'v_win', 'v_lose', 'v_draw', 'v_star', 'v_ops']) VOICES[n] = new Audio('assets/voice/' + n + '.mp3');
  let lastVoice = null;
  function playVoice(n) {
    const a = VOICES[n]; if (!a) return;
    try { if (lastVoice && lastVoice !== a) lastVoice.pause(); lastVoice = a; a.currentTime = 0; a.volume = 0.9; a.play().catch(() => {}); } catch (e) {}
  }

  /* ---------- imagens (sprites e efeitos) ---------- */
  const IMGS = {};
  for (const f of ['ach_arthur.png', 'ach_malu.png', 'ach_luiz.png', 'ach_renata.png',
                   'fx/art_fx_collect.png', 'fx/art_fx_dust.png', 'fx/art_fx_hit.png', 'fx/art_fx_pop.png', 'fx/art_fx_splash.png']) {
    const im = new Image(); im.src = 'assets/' + f; IMGS[f] = im;
  }
  const FXS = {
    collect: { file: 'fx/art_fx_collect.png', cell: 32, frames: 7, dur: 0.38 },
    dust: { file: 'fx/art_fx_dust.png', cell: 32, frames: 8, dur: 0.32 },
    hit: { file: 'fx/art_fx_hit.png', cell: 40, frames: 7, dur: 0.34 },
    pop: { file: 'fx/art_fx_pop.png', cell: 48, frames: 12, dur: 0.5 }
  };
  let fxList = [];
  function spawnFx(name, x, y, scale) {
    const meta = FXS[name]; if (meta) fxList.push({ meta, x, y, t: 0, sc: scale || 2.4 });
  }

  /* ---------- RNG / decoração ---------- */
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  const decor = (() => {
    const rnd = rng(4242);
    const items = [];
    let x = 120;
    while (x < ARENA_W + 200) {
      const r = rnd();
      if (r < 0.3) items.push({ type: 'house', x, s: 0.8 + rnd() * 0.3, hue: Math.floor(rnd() * 3) });
      else items.push({ type: 'tree', x, s: 0.7 + rnd() * 0.6 });
      x += 130 + rnd() * 150;
    }
    return items;
  })();

  const snow = [];
  {
    const r = rng(99);
    for (let i = 0; i < 120; i++) {
      snow.push({ x: r() * W, y: r() * H, rad: 0.8 + r() * 2.3, v: 26 + r() * 60, drift: r() * 6.28, sp: 0.5 + r(), a: 0.35 + r() * 0.5 });
    }
  }
  function updateSnow(dt) {
    for (const f of snow) {
      f.y += f.v * dt;
      f.x += Math.sin(t * f.sp + f.drift) * 14 * dt;
      if (f.y > H + 6) { f.y = -6; f.x = Math.random() * W; }
      if (f.x < -10) f.x = W + 10;
      if (f.x > W + 10) f.x = -10;
    }
  }

  /* ============================================================
     REDE
     ============================================================ */
  function wsUrl() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; }
  function connect(cb) {
    if (ws && ws.readyState === 1) { cb(); return; }
    if (ws && ws.readyState === 0) { pendingCb = cb; return; }
    pendingCb = cb;
    ws = new WebSocket(wsUrl());
    ws.onopen = () => { const f = pendingCb; pendingCb = null; if (f) f(); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (_) { return; } onMsg(m); };
    ws.onclose = () => { if (roomCode) resetToMenu('Conexão perdida. Tente de novo.'); };
    ws.onerror = () => {};
  }
  function send(obj) {
    if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(obj)); return true; } catch (e) {} }
    return false;
  }

  function onMsg(m) {
    if (m.t === 'room') {
      mySlot = m.you;
      isHost = !!m.host;
      roomCode = m.code;
      menuMsg.textContent = '';
      prevState = null;
      awardDone = false;
      lobbyCode.textContent = m.code;
      lobbyMsg.textContent = '';
      setView('lobby');
      playVoice('v_room');
      updateLobby();
      return;
    }
    if (m.t === 'err') {
      if (view === 'lobby') lobbyMsg.textContent = m.msg || 'Erro.';
      else menuMsg.textContent = m.msg || 'Erro.';
      return;
    }
    if (m.t === 'oppLeft') { lobbyMsg.textContent = m.msg || ''; return; }
    if (m.t === 's') { onState(m); return; }
  }

  function resetToMenu(msg) {
    mySlot = -1; isHost = false; roomCode = null; state = null; prevState = null;
    keys.l = keys.r = false; jumpPend = false; shootDown = false;
    menuMsg.textContent = msg || '';
    setView('menu');
  }

  function playerCount() {
    let n = 0;
    if (state && state.p) for (const p of state.p) if (p) n++;
    return n;
  }

  function updateLobby() {
    if (!state || !state.p) return;
    const list = $('lobby-list');
    let html = '';
    for (let i = 0; i < 4; i++) {
      const p = state.p[i];
      if (!p) continue;
      const c = CHARS[p[13]] || { name: '?' };
      const tags = [];
      if (i === mySlot) tags.push('você');
      if (i === state.host) tags.push('anfitrião');
      html += '<li><span>' + c.name + '</span>' + (tags.length ? '<span class="tag">' + tags.join(' · ') + '</span>' : '') + '</li>';
    }
    list.innerHTML = html;
    const count = playerCount();
    if (mySlot === state.host) {
      lobbyHint.classList.add('hidden');
      btnStart.classList.remove('hidden');
      btnStart.disabled = count < 2;
      btnStart.textContent = count < 2 ? 'Aguardando mais 1 jogador…' : 'Começar a partida (' + count + ' jogadores)';
    } else {
      btnStart.classList.add('hidden');
      lobbyHint.classList.remove('hidden');
    }
  }

  function onState(st) {
    prevState = state;
    state = st;

    if (st.phase === 'lobby') {
      if (roomCode) { setView('lobby'); updateLobby(); }
      return;
    }
    if (st.phase === 'matchover') {
      showEnd(st);
      return;
    }

    setView('game');
    updateHud(st);

    let btxt = '';
    if (st.phase === 'countdown') btxt = 'Vai começar em ' + Math.max(1, Math.ceil(st.until / 1000));
    if (btxt) { bannerEl.textContent = btxt; bannerEl.classList.remove('hidden'); }
    else bannerEl.classList.add('hidden');

    if (prevState && prevState.phase !== st.phase) {
      if (st.phase === 'countdown') { playWav('blip', 0.4); playVoice('v_go'); }
      if (st.phase === 'play' && prevState.phase === 'countdown') { shootDown = false; awardDone = false; }
    }
    if (prevState && prevState.p && st.p) {
      if (st.b.length > prevState.b.length) playWav('shoot', 0.35);
      for (let i = 0; i < 4; i++) {
        const a = prevState.p[i], b = st.p[i];
        if (!a || !b) continue;
        if (a[3] && !b[3]) playWav('jump', 0.3);
        if (b[4] < a[4]) { playWav('hurt', 0.5); spawnFx('hit', b[0] + 32, b[1] - 50, 2.6); if (i === mySlot) playVoice('v_ops'); }
        if (b[4] > a[4]) { playWav('powerup', 0.45); spawnFx('collect', b[0] + 32, b[1] - 50, 2.4); if (i === mySlot) playVoice('v_star'); }
        if (b[12] > a[12]) { playWav('coin', 0.5); spawnFx('pop', b[0] + 32, b[1] - 64, 2.2); }
      }
    }
  }

  function updateHud(st) {
    for (let i = 0; i < 4; i++) {
      const card = $('hcard-' + i);
      const p = st.p[i];
      if (!p) { card.classList.add('hidden'); continue; }
      card.classList.remove('hidden');
      card.classList.toggle('me', i === mySlot);
      const ch = CHARS[p[13]] || { name: '?' };
      $('hname-' + i).textContent = ch.name;
      const hp = Math.max(0, Math.min(100, p[4]));
      const fill = $('hfill-' + i);
      fill.style.width = hp + '%';
      fill.style.background = hp > 50 ? '#4cd964' : (hp > 25 ? '#ffcc00' : '#ff453a');
      $('hpts-' + i).textContent = p[12];
    }
    const secs = Math.max(0, st.time);
    hudTime.textContent = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
  }

  function showEnd(st) {
    setView('end');
    const w = st.mw;
    const wName = w >= 0 && st.p[w] ? (CHARS[st.p[w][13]] || { name: '?' }).name : null;
    endTitle.textContent = w < 0 ? 'Empate!' : (w === mySlot ? '🏆 Você venceu!' : wName + ' venceu!');
    if (w < 0) playVoice('v_draw'); else if (w === mySlot) playVoice('v_win'); else playVoice('v_lose');

    const rows = [];
    for (let i = 0; i < 4; i++) {
      const p = st.p[i];
      if (!p) continue;
      const c = CHARS[p[13]] || { name: '?' };
      rows.push({ name: c.name, pts: p[12], me: i === mySlot });
    }
    rows.sort((a, b) => b.pts - a.pts);
    endScore.textContent = rows.map(r => r.name + ' ' + r.pts).join(' · ');

    if (!awardDone && mySlot >= 0 && st.p[mySlot]) {
      awardDone = true;
      const myPts = st.p[mySlot][12];
      const won = st.mw === mySlot ? 20 : 0;
      const gain = 5 + myPts * 10 + won;
      const charId = CHARS[st.p[mySlot][13]].id;
      const total = addCoins(charId, gain);
      endCoins.textContent = '+' + gain + ' moedas de gelo para ' + CHARS[st.p[mySlot][13]].name + ' (total ' + total + ')';
    }

    if (isHost) {
      $('btn-again').classList.remove('hidden');
      endHint.textContent = '';
    } else {
      $('btn-again').classList.add('hidden');
      endHint.textContent = 'Aguardando o anfitrião começar outra partida…';
    }
  }

  /* ---------- Views ---------- */
  function show(el) { el.classList.remove('hidden'); }
  function hide(el) { el.classList.add('hidden'); }
  function setView(v) {
    if (view === v) return;
    view = v;
    hide(overlayMenu); hide(overlayLobby); hide(overlayEnd); hide(hud); hide(bannerEl); hide(touchControls);
    if (v === 'menu') show(overlayMenu);
    else if (v === 'lobby') show(overlayLobby);
    else if (v === 'game') { show(hud); if (touchActive()) show(touchControls); }
    else if (v === 'end') show(overlayEnd);
  }

  /* ============================================================
     ENTRADA
     ============================================================ */
  let touchDetected = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
  if (!touchDetected) {
    window.addEventListener('touchstart', () => { touchDetected = true; if (view === 'game') show(touchControls); }, { passive: true, once: true });
  }
  const coarse = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || touchDetected;
  function touchActive() { return coarse || touchDetected; }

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
  /* envio imediato do estado de controle (evita perder toque/tecla rápida) */
  function pushInput(jump) {
    if (!roomCode || !ws || ws.readyState !== 1 || view !== 'game') return;
    send({ t: 'i', l: keys.l ? 1 : 0, r: keys.r ? 1 : 0, j: jump ? 1 : 0, sh: shootDown ? 1 : 0 });
  }

  bindHold($('tc-left'), () => { keys.l = true; pushInput(false); }, () => { keys.l = false; pushInput(false); });
  bindHold($('tc-right'), () => { keys.r = true; pushInput(false); }, () => { keys.r = false; pushInput(false); });
  bindHold($('tc-jump'), () => { jumpPend = true; pushInput(true); jumpPend = false; }, null);
  bindHold($('tc-shoot'), () => { shootDown = true; pushInput(false); }, () => { shootDown = false; pushInput(false); });

  /* PC: segurar o botão do mouse na tela também carrega e lança a bola */
  canvas.addEventListener('mousedown', e => {
    if (e.button === 0 && view === 'game') { e.preventDefault(); ensureAudio(); shootDown = true; pushInput(false); }
  });
  window.addEventListener('mouseup', e => { if (e.button === 0 && shootDown) { shootDown = false; pushInput(false); } });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  window.addEventListener('keydown', e => {
    const c = e.code;
    const handled = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space', 'KeyA', 'KeyD', 'KeyW', 'KeyZ', 'KeyJ', 'ShiftLeft'];
    if (handled.includes(c)) e.preventDefault();
    let ch = false;
    if (c === 'ArrowLeft' || c === 'KeyA') { if (!keys.l) ch = true; keys.l = true; }
    if (c === 'ArrowRight' || c === 'KeyD') { if (!keys.r) ch = true; keys.r = true; }
    if (c === 'Space' || c === 'ArrowUp' || c === 'KeyW') { if (!e.repeat) { jumpPend = true; pushInput(true); jumpPend = false; } }
    if (c === 'KeyZ' || c === 'KeyJ' || c === 'ShiftLeft') { if (!shootDown) ch = true; shootDown = true; }
    if (ch) pushInput(false);
    if ((c === 'Enter' || c === 'NumpadEnter') && view === 'menu') tryJoin();
  });
  window.addEventListener('keyup', e => {
    const c = e.code;
    let ch = false;
    if (c === 'ArrowLeft' || c === 'KeyA') { keys.l = false; ch = true; }
    if (c === 'ArrowRight' || c === 'KeyD') { keys.r = false; ch = true; }
    if (c === 'KeyZ' || c === 'KeyJ' || c === 'ShiftLeft') { shootDown = false; ch = true; }
    if (ch) pushInput(false);
  });
  window.addEventListener('blur', () => {
    keys.l = keys.r = false; shootDown = false; jumpPend = false;
    pushInput(false);
  });

  /* ---------- Picker ---------- */
  function renderPicker() {
    picker.innerHTML = '';
    CHARS.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'pick' + (i === myChar ? ' sel' : '');
      b.innerHTML = '<span class="chip" style="background:' + c.color + '"></span><span class="pname">' + c.name + '</span>';
      b.addEventListener('click', () => {
        myChar = i;
        mySkin = Number(readObj(K_EQUIP)[c.id]) || 0;
        try { localStorage.setItem(K_CHAR, c.id); } catch (e) {}
        renderPicker();
      });
      picker.appendChild(b);
    });
  }

  /* ---------- Botões ---------- */
  $('btn-create').addEventListener('click', () => {
    ensureAudio();
    menuMsg.textContent = '';
    connect(() => send({ t: 'create', ch: myChar, skin: mySkin }));
  });
  function tryJoin() {
    ensureAudio();
    const code = (codeInput.value || '').trim().toUpperCase();
    if (code.length !== 4) { menuMsg.textContent = 'Digite o código de 4 letras da sala.'; return; }
    menuMsg.textContent = '';
    connect(() => send({ t: 'join', code, ch: myChar, skin: mySkin }));
  }
  $('btn-join').addEventListener('click', tryJoin);
  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  });
  btnStart.addEventListener('click', () => { ensureAudio(); send({ t: 'start' }); });
  function doLeave() { send({ t: 'leave' }); resetToMenu(''); }
  $('btn-leave-lobby').addEventListener('click', doLeave);
  $('btn-back').addEventListener('click', doLeave);
  $('btn-again').addEventListener('click', () => { ensureAudio(); send({ t: 'rematch' }); });

  setInterval(() => {
    if (!ws || ws.readyState !== 1 || !roomCode) return;
    if (view !== 'game') { jumpPend = false; return; }
    send({ t: 'i', l: keys.l ? 1 : 0, r: keys.r ? 1 : 0, j: jumpPend ? 1 : 0, sh: shootDown ? 1 : 0 });
    jumpPend = false;
  }, 40);

  /* ============================================================
     DESENHO
     ============================================================ */
  function frameBegin() {
    const cw = canvas.width, ch = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(0, 0, cw, ch);
    const s = Math.min(cw / W, ch / H);
    ctx.setTransform(s, 0, 0, s, (cw - W * s) / 2, (ch - H * s) / 2);
  }

  function drawSky() {
    const cols = [PAL.ink, PAL.navy, PAL.blue, PAL.slate];
    const hb = Math.ceil(H / cols.length);
    for (let i = 0; i < cols.length; i++) { ctx.fillStyle = cols[i]; ctx.fillRect(0, i * hb, W, hb); }
    ctx.fillStyle = PAL.gray;
    ctx.beginPath(); ctx.arc(792, 88, 40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PAL.gold;
    ctx.beginPath(); ctx.arc(792, 88, 32, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PAL.white;
    ctx.beginPath(); ctx.arc(784, 80, 16, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 42; i++) {
      const sx = (i * 137 + 40) % W;
      const sy = 14 + ((i * 89) % 160);
      if (Math.sin(t * 1.6 + i * 0.7) < -0.7) continue;
      ctx.fillStyle = (i % 3 === 0) ? PAL.cyan : PAL.white;
      ctx.fillRect(sx, sy, 3, 3);
    }
  }

  function drawHills() {
    for (let layer = 0; layer < 2; layer++) {
      const par = 0.22 + layer * 0.2;
      const off = cam * par;
      ctx.fillStyle = layer === 0 ? PAL.ink : PAL.dark;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 24) {
        const wx = x + off;
        const y = 322 + layer * 42 + Math.sin(wx * 0.004 + layer * 1.7) * 26 + Math.sin(wx * 0.011) * 10;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawPine(x, baseY, s) {
    ctx.save(); ctx.translate(x, baseY); ctx.scale(s, s);
    ctx.fillStyle = PAL.dark;
    ctx.fillRect(-5, -26, 10, 28);
    const cols = [PAL.ink, PAL.teal, PAL.teal];
    for (let i = 0; i < 3; i++) {
      const apexY = -152 + i * 36, baseY2 = -112 + i * 36, half = 30 + i * 14;
      ctx.fillStyle = cols[i];
      ctx.beginPath();
      ctx.moveTo(0, apexY); ctx.lineTo(half, baseY2); ctx.lineTo(-half, baseY2);
      ctx.closePath(); ctx.fill();
      const capH = (baseY2 - apexY) * 0.42;
      ctx.fillStyle = PAL.white;
      ctx.beginPath();
      ctx.moveTo(0, apexY); ctx.lineTo(half * 0.42, apexY + capH); ctx.lineTo(-half * 0.42, apexY + capH);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = PAL.gray;
    ctx.beginPath(); ctx.ellipse(0, 2, 30, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  const HOUSE_PALETTES = [
    { w: PAL.dark, r: PAL.slate, s: PAL.ink },
    { w: PAL.teal, r: PAL.slate, s: PAL.ink },
    { w: PAL.plum, r: PAL.slate, s: PAL.ink }
  ];

  function drawHouse(x, baseY, s, hue) {
    const pal = HOUSE_PALETTES[hue % HOUSE_PALETTES.length];
    ctx.save(); ctx.translate(x, baseY); ctx.scale(s, s);
    ctx.fillStyle = pal.w;
    ctx.fillRect(-48, -74, 96, 74);
    ctx.fillStyle = pal.r;
    ctx.beginPath(); ctx.moveTo(-60, -72); ctx.lineTo(60, -72); ctx.lineTo(0, -122); ctx.closePath(); ctx.fill();
    ctx.fillStyle = PAL.white;
    ctx.beginPath();
    ctx.moveTo(-60, -72); ctx.lineTo(0, -122); ctx.lineTo(60, -72);
    ctx.lineTo(60, -78); ctx.lineTo(0, -128); ctx.lineTo(-60, -78);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(-12, -46, 24, 46);
    ctx.fillStyle = PAL.gold;
    ctx.beginPath(); ctx.arc(6, -23, 2.4, 0, Math.PI * 2); ctx.fill();
    for (const wx of [-38, 18]) {
      ctx.fillStyle = PAL.gold;
      ctx.fillRect(wx, -60, 20, 20);
      ctx.strokeStyle = pal.s; ctx.lineWidth = 2;
      ctx.strokeRect(wx, -60, 20, 20);
      ctx.beginPath();
      ctx.moveTo(wx + 10, -60); ctx.lineTo(wx + 10, -40);
      ctx.moveTo(wx, -50); ctx.lineTo(wx + 20, -50);
      ctx.stroke();
    }
    const lt = t * 3 + x * 0.01;
    const bulbs = [PAL.red, PAL.gold, PAL.green, PAL.sky];
    for (let i = 0; i <= 8; i++) {
      const k = i / 8;
      const lx = -60 + 60 * k, ly = -72 - 50 * k + 4;
      const lx2 = 60 - 60 * k, ly2 = -72 - 50 * k + 4;
      ctx.fillStyle = bulbs[i % bulbs.length];
      ctx.globalAlpha = Math.sin(lt + i * 1.1) > 0.2 ? 1 : 0.4;
      ctx.beginPath(); ctx.arc(lx, ly, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(lx2, ly2, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawGround() {
    ctx.fillStyle = PAL.white;
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
    ctx.fillStyle = PAL.gray;
    ctx.fillRect(0, GROUND_Y + 30, W, H - GROUND_Y - 30);
    ctx.fillStyle = PAL.slate;
    ctx.fillRect(0, GROUND_Y + 66, W, H - GROUND_Y - 66);
    ctx.fillStyle = PAL.cyan;
    ctx.fillRect(0, GROUND_Y, W, 6);
    for (let i = 0; i < 90; i++) {
      const wx = ((i * 197) % ARENA_W) - cam;
      if (wx < -4 || wx > W + 4) continue;
      const sy = GROUND_Y + 14 + ((i * 53) % (H - GROUND_Y - 22));
      const a = 0.35 + 0.4 * Math.abs(Math.sin(t * 2 + i));
      ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')';
      ctx.fillRect(wx, sy, 2 + (i % 2), 2);
    }
  }

  function rrPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawSolid(s) {
    if (s.h > 40) {
      const top = s.y, r = Math.min(s.w, s.h) * 0.5;
      ctx.beginPath();
      ctx.moveTo(s.x, GROUND_Y);
      ctx.lineTo(s.x, top + r);
      ctx.quadraticCurveTo(s.x, top, s.x + r, top);
      ctx.lineTo(s.x + s.w - r, top);
      ctx.quadraticCurveTo(s.x + s.w, top, s.x + s.w, top + r);
      ctx.lineTo(s.x + s.w, GROUND_Y);
      ctx.closePath();
      ctx.fillStyle = PAL.white;
      ctx.fill();
      ctx.fillStyle = PAL.gray;
      ctx.fillRect(s.x, top + 44, s.w, GROUND_Y - top - 44);
      ctx.fillStyle = PAL.slate;
      ctx.fillRect(s.x, GROUND_Y - 16, s.w, 16);
      ctx.strokeStyle = PAL.slate;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = PAL.cyan;
      ctx.beginPath(); ctx.ellipse(s.x + s.w * 0.35, top + 10, s.w * 0.16, 4, -0.2, 0, Math.PI * 2); ctx.fill();
    } else {
      rrPath(s.x, s.y, s.w, s.h, 10);
      ctx.fillStyle = PAL.white;
      ctx.fill();
      ctx.fillStyle = PAL.gray;
      rrPath(s.x + 3, s.y + s.h * 0.55, s.w - 6, s.h * 0.42, 6);
      ctx.fill();
      ctx.strokeStyle = PAL.slate;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = PAL.white;
      for (let i = 0; i < Math.floor(s.w / 34); i++) {
        ctx.beginPath();
        ctx.ellipse(s.x + 18 + i * 34, s.y + 1, 15, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function starPath(cx, cy, R) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? R * 0.46 : R;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawStar(x, y) {
    const yy = y + Math.sin(t * 3 + x * 0.01) * 6;
    ctx.save(); ctx.translate(x, yy);
    starPath(0, 0, 22);
    ctx.fillStyle = PAL.gold; ctx.fill();
    ctx.strokeStyle = PAL.white; ctx.lineWidth = 3; ctx.stroke();
    starPath(0, 0, 9);
    ctx.fillStyle = PAL.white; ctx.fill();
    ctx.restore();
  }

  function drawProj(x, y, charged, skin) {
    const r = charged ? 13 : 9;
    if (skin === 1) {
      starPath(x, y, r + 3);
      ctx.fillStyle = PAL.gold; ctx.fill();
      ctx.strokeStyle = PAL.white; ctx.lineWidth = 3; ctx.stroke();
    } else if (skin === 2) {
      ctx.fillStyle = PAL.sky;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = PAL.cyan; ctx.lineWidth = 3; ctx.stroke();
    } else if (skin === 3) {
      ctx.fillStyle = PAL.red;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.gold;
      ctx.fillRect(x - r, y - 3, r * 2, 6);
      ctx.strokeStyle = PAL.white; ctx.lineWidth = 2; ctx.stroke();
    } else {
      ctx.fillStyle = PAL.white;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = PAL.slate; ctx.lineWidth = 3; ctx.stroke();
    }
  }

  /* ---------- personagens ---------- */
  function drawBallInHand(o, x, y) {
    if (!o.charging) return;
    const r = 7 + o.charge * 8;
    ctx.fillStyle = PAL.white;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = o.charge >= 1 ? PAL.cyan : PAL.gray;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  function drawDogHero(c, moving, gallop, o) {
    const wag = Math.sin(t * 9) * 0.5 + (moving ? 0.5 : 0);
    ctx.strokeStyle = c.body; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-28, -34);
    ctx.quadraticCurveTo(-44, -40 - wag * 8, -46, -58 - wag * 8);
    ctx.stroke();

    ctx.strokeStyle = c.ear; ctx.lineWidth = 8;
    const legs = o.onGround ? [[-18, gallop * 6], [18, -gallop * 6]] : [[-18, 9], [18, -7]];
    ctx.save(); ctx.globalAlpha = o.alpha * 0.85;
    for (const l of legs) {
      ctx.beginPath(); ctx.moveTo(l[0], -14); ctx.lineTo(l[0] + l[1], 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(l[0] + 8, -14); ctx.lineTo(l[0] + 8 + l[1], 0); ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = c.body;
    ctx.beginPath(); ctx.ellipse(-2, -28, 30, 19, 0, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = c.scarf;
    ctx.beginPath(); ctx.ellipse(15, -32, 8, 11, 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(10, -24); ctx.lineTo(2, -12); ctx.lineTo(10, -12); ctx.lineTo(14, -22);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = c.body;
    ctx.beginPath(); ctx.arc(26, -44, 16, 0, Math.PI * 2); ctx.fill();

    ctx.save(); ctx.translate(16, -54);
    ctx.rotate(-0.45 + (moving ? Math.sin(animT * 16) * 0.12 : 0));
    ctx.fillStyle = c.ear;
    ctx.beginPath(); ctx.ellipse(0, 8, 7, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    if (c.bow) {
      ctx.fillStyle = '#ff7eb6';
      ctx.beginPath(); ctx.ellipse(22, -64, 7, 5, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(33, -64, 7, 5, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd1e6';
      ctx.beginPath(); ctx.arc(27.5, -63, 3, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = '#fff6e6';
    ctx.beginPath(); ctx.ellipse(38, -40, 9, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2418';
    ctx.beginPath(); ctx.arc(45, -42, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(30, -48, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(30.8, -48.8, 0.9, 0, Math.PI * 2); ctx.fill();

    drawBallInHand(o, 48, -30);
  }

  function drawKidHero(c, moving, gallop, o) {
    ctx.strokeStyle = c.boots; ctx.lineWidth = 8; ctx.lineCap = 'round';
    const legs = o.onGround ? [[-4, gallop * 7], [8, -gallop * 7]] : [[-4, 8], [8, -4]];
    for (const l of legs) {
      ctx.beginPath(); ctx.moveTo(l[0], -20); ctx.lineTo(l[0] + l[1], -3); ctx.stroke();
    }

    ctx.fillStyle = c.coat;
    rrPath(-16, -58, 40, 42, 13); ctx.fill();

    ctx.strokeStyle = c.coat; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(8, -48); ctx.lineTo(24, -36 + gallop * 4); ctx.stroke();
    ctx.fillStyle = c.mitten;
    ctx.beginPath(); ctx.arc(25, -35 + gallop * 4, 5.5, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = c.scarf;
    rrPath(-8, -63, 28, 9, 4); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(2, -55); ctx.lineTo(-9, -32); ctx.lineTo(-1, -31); ctx.lineTo(9, -53);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = c.skin;
    ctx.beginPath(); ctx.arc(14, -74, 14, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = c.hair;
    if (c.braid) {
      ctx.beginPath(); ctx.ellipse(-2, -72, 7, 8, 0.2, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.arc(-9, -62 + i * 7, 5 - i * 0.5, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.beginPath(); ctx.arc(11, -76, 14, Math.PI * 0.95, Math.PI * 1.95); ctx.fill();
    }

    ctx.fillStyle = c.hat;
    ctx.beginPath(); ctx.arc(14, -80, 14.5, Math.PI, 0); ctx.closePath(); ctx.fill();
    rrPath(0, -82, 29, 7, 3); ctx.fill();
    ctx.fillStyle = c.pom;
    ctx.beginPath(); ctx.arc(14, -96, 5, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#2b1b12';
    ctx.beginPath(); ctx.arc(20, -72, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b0463c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(18, -68, 4, 0.25, Math.PI - 0.25); ctx.stroke();

    drawBallInHand(o, 36, -42);
  }

  function drawHero(chIdx, cx, feetY, face, o) {
    const c = CHARS[chIdx];
    if (!c) return;
    ctx.save();
    ctx.globalAlpha = o.alpha;
    ctx.translate(cx, feetY);
    ctx.fillStyle = 'rgba(26,28,44,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 2, 30, 7, 0, 0, Math.PI * 2); ctx.fill();
    if (face < 0) ctx.scale(-1, 1);
    const spr = IMGS['ach_' + c.id + '.png'];
    if (spr && spr.naturalWidth) {
      const nF = (spr.naturalWidth % 9 === 0 && spr.naturalWidth >= 576) ? 9 : 5;
      const cw = Math.round(spr.naturalWidth / nF), ch = spr.naturalHeight, S = 2;
      const gap = ch === 64 ? 5 : 0;
      let fr = 0;
      if (nF === 9) {
        if (!o.onGround) fr = 8;
        else if (o.moving) fr = 4 + (Math.floor(animT * 12) % 4);
        else fr = (Math.floor(t * 5) % 4);
      } else {
        if (!o.onGround) fr = 4;
        else if (o.moving) fr = 2 + (Math.floor(animT * 12) % 2);
        else fr = (Math.floor(t * 2.2) % 2);
      }
      ctx.drawImage(spr, fr * cw, 0, cw, ch, -Math.round(cw * S / 2), -ch * S + gap * S, cw * S, ch * S);
    } else if (c.kind === 'dog') drawDogHero(c, o.moving, o.gallop, o);
    else drawKidHero(c, o.moving, o.gallop, o);
    drawBallInHand(o, 42, -46);
    ctx.restore();
  }

  function drawPlayerBar(chIdx, cx, feetY, hp) {
    const c = CHARS[chIdx] || { name: '?', kind: 'dog' };
    const pct = Math.max(0, Math.min(100, hp)) / 100;
    const bw = 56, bh = 7;
    const by = feetY - (c.kind === 'dog' ? 88 : 106);
    const bx = cx - bw / 2;
    ctx.save();
    ctx.font = '700 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(10,20,50,0.75)';
    ctx.strokeText(c.name, cx, by - 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(c.name, cx, by - 6);
    rrPath(bx, by, bw, bh, 3.5);
    ctx.fillStyle = 'rgba(10,20,50,0.6)';
    ctx.fill();
    rrPath(bx + 1, by + 1, Math.max(0, (bw - 2) * pct), bh - 2, 3);
    ctx.fillStyle = pct > 0.5 ? '#4cd964' : (pct > 0.25 ? '#ffcc00' : '#ff453a');
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1;
    rrPath(bx, by, bw, bh, 3.5);
    ctx.stroke();
    ctx.restore();
  }

  /* ============================================================
     LOOP
     ============================================================ */
  function updateVisual(dt) {
    let targetX = 0;
    if (state && state.p) {
      const me = state.p[mySlot >= 0 ? mySlot : 0];
      if (me) targetX = me[0] + HERO_W / 2 - W * 0.4;
    } else if (mySlot >= 0) {
      targetX = SPAWNS[mySlot] + HERO_W / 2 - W * 0.4;
    }
    targetX = Math.max(0, Math.min(ARENA_W - W, targetX));
    cam += (targetX - cam) * Math.min(1, dt * 8);

    for (let i = 0; i < 4; i++) {
      let tx = SPAWNS[i], ty = GROUND_Y;
      const p = state && state.p ? state.p[i] : null;
      if (p) { tx = p[0]; ty = p[1]; }
      const k = Math.min(1, dt * 18);
      disp[i].x += (tx - disp[i].x) * k;
      disp[i].y += (ty - disp[i].y) * k;
      if (p && p[9] && p[3]) animT += dt;
    }
    for (const q of fxList) q.t += dt;
    fxList = fxList.filter(q => q.t < q.meta.dur);
    updateSnow(dt);
  }

  function render() {
    frameBegin();
    drawSky();
    drawHills();

    ctx.save();
    ctx.translate(-cam * 0.85, 0);
    for (const it of decor) {
      if (it.type === 'tree') drawPine(it.x, GROUND_Y - 2, it.s);
      else drawHouse(it.x, GROUND_Y - 4, it.s, it.hue);
    }
    ctx.restore();

    drawGround();

    ctx.save();
    ctx.translate(-cam, 0);
    for (const s of SOLIDS) drawSolid(s);

    if (state && state.st) for (const s of state.st) drawStar(s[0], s[1]);
    else for (let i = 0; i < 3; i++) drawStar(STAR_SPOTS[i].x, STAR_SPOTS[i].y);

    if (state && state.b) for (const b of state.b) drawProj(b[0], b[1], !!b[2], b[3] || 0);

    for (let i = 0; i < 4; i++) {
      const p = state && state.p ? state.p[i] : null;
      if (state) { if (!p || !p[5]) continue; }
      else if (i > 1) continue;
      let face = i % 2 === 0 ? 1 : -1, moving = false, onGround = true, charging = false, charge = 0, alpha = 1;
      if (p) {
        face = p[2]; moving = !!p[9] && !!p[3]; onGround = !!p[3];
        charging = !!p[10]; charge = p[7];
        if (p[6]) alpha = 0.55 + 0.25 * Math.sin(t * 22);
      }
      const chIdx = p ? p[13] : i;
      const gallop = (moving && onGround) ? Math.sin(animT * 16) : 0;
      const cx = disp[i].x + HERO_W / 2;
      drawHero(chIdx, cx, disp[i].y, face, { moving, onGround, charging, charge, alpha, gallop });
      if (p) drawPlayerBar(chIdx, cx, disp[i].y, p[4]);
    }
    for (const q of fxList) {
      const meta = q.meta, img = IMGS[meta.file];
      if (!img || !img.naturalWidth) continue;
      const fi = Math.min(meta.frames - 1, Math.floor(q.t / meta.dur * meta.frames));
      const sz = meta.cell * q.sc;
      ctx.drawImage(img, fi * meta.cell, 0, meta.cell, meta.cell, q.x - sz / 2, q.y - sz / 2, sz, sz);
    }
    ctx.restore();

    for (const f of snow) {
      ctx.fillStyle = 'rgba(255,255,255,' + f.a.toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(f.x, f.y, f.rad, 0, Math.PI * 2); ctx.fill();
    }
  }

  function frame(now) {
    const dt = Math.min(0.033, Math.max(0.001, (now - last) / 1000));
    last = now;
    t += dt;
    updateVisual(dt);
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  setInterval(() => {
    if (view === 'game' && touchActive()) show(touchControls);
    else if (view !== 'game') hide(touchControls);
  }, 200);

  /* ---------- início ---------- */
  initChar();
  renderPicker();
  setView('menu');
})();
