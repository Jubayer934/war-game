const canvas = document.getElementById('field');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const rangeBtn = document.getElementById('rangeBtn');
const goldEl = document.getElementById('gold');
const minersEl = document.getElementById('miners');
const battalionBtns = document.querySelectorAll('#battalions button');
let battalion = 0;          // বাছাই করা দল
const buyBtn = document.getElementById('buyBtn');
const restartBtn = document.getElementById('restartBtn');
const lobbyBtn = document.getElementById('lobbyBtn');
const $ = (id) => document.getElementById(id);

const TILT = 0.75;          // উপর থেকে কাত করে দেখা
const HEAD_ROOM = 40;       // উপরের গাছের মাথার জায়গা
const COLORS = ['#c8402f', '#2f6fc8', '#2f9e55', '#d9a81e'];
const NAMES = ['লাল', 'নীল', 'সবুজ', 'হলুদ'];
const SIZES = {
  statue: 130, goldmine: 90,
  miner: 62, coin: 34,
  tree_1: 90, tree_2: 90, rock_1: 55, rock_2: 45, grass: 40,
};

const armyBtns = document.querySelectorAll('#army button');
const MARKS = [['সৈ', 13], ['তী', 13], ['অ', 15], ['হা', 19]]; // ছবি আসার আগে: অক্ষর আর মাপ
const orderBtns = document.querySelectorAll('#orders button');
const R_ORDER = [0, 1, 2, 3];  // চিহ্নের মাপের ক্রম
let map = null;
let showRange = false;
let players = 4;            // কতজনের room বানানো হবে
let room = null;            // যে room-এ আছি
let socket = null;
const sizeBtns = document.querySelectorAll('#sizes button');
const images = {};
let ME = 0;                 // আমার ঘাঁটির নম্বর, server বলে দেয়
const ACTS = ['walk', 'carry', 'mine'];
const FRAMES = { idle: 1, walk: 4, carry: 4, mine: 3 };
let rules = null;
let prev = null;            // আগের আর এখনকার অবস্থা, মাঝেরটা মসৃণ করে আঁকা হয়
let next = null;
let nextAt = 0;
const coins = [];           // সোনা জমার চিহ্ন
const KINDS = ['soldier', 'archer', 'cavalry', 'elephant'];
const UNIT_SIZE = [62, 62, 93, 124];
const UNIT_FRAMES = { idle: 1, walk: 4, attack: 3, death: 3 };
const effects = [];         // আঘাতের ঝলক আর ধুলো
const shots = [];           // মূর্তির ছোড়া তীর
const corpses = [];         // পড়ে যাওয়া মজুর
const facing = new Map();   // কে কোন দিকে মুখ করে আছে (মজুর আর সৈনিক)
const DRAW_MS = 150;        // ধনুক টানা
const FLY_MS = 250;         // তীর উড়ে যাওয়া
const bn = (n) => n.toLocaleString('bn-BD', { useGrouping: false });
// খেলোয়াড় নাম না দিলে রঙের নাম
const nameOf = (i) => room?.names[i] || NAMES[i];

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// class="team" অংশে খেলোয়াড়ের রঙ বসায়
function teamImage(text, color) {
  const colored = text.replace(/(<svg[^>]*>)/, `$1<style>.team{fill:${color}}</style>`);
  return loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(colored));
}

// একটা ছবি থেকে চার রঙের চারটা ছবি: images[নাম + খেলোয়াড়]
async function loadTeam(file, name) {
  const res = await fetch(`svg/${file}.svg`);
  if (!res.ok) throw new Error(file);
  const text = await res.text();
  await Promise.all(COLORS.map(async (c, i) => { images[name + i] = await teamImage(text, c); }));
}

async function loadAll() {
  const plain = ['arrow', 'goldmine', 'coin', 'tree_1', 'tree_2', 'rock_1', 'rock_2', 'grass'];
  const miner = [];
  for (const [act, count] of Object.entries(FRAMES)) {
    for (const dir of ['front', 'back', 'left']) {
      for (let f = 1; f <= count; f++) miner.push(`miner_${act}_${dir}_${f}`);
    }
  }
  await Promise.all([
    ...plain.map(async (n) => { images[n] = await loadImage(`svg/${n}.svg`); }),
    ...['idle', 'shoot_1', 'shoot_2', 'damaged', 'broken'].map((n) => loadTeam(`statue_${n}`, `statue_${n}_`)),
    ...['front', 'back', 'left'].flatMap((d) => [1, 2, 3].map((f) => loadTeam(`miner_death_${d}_${f}`, `miner_death_${d}_${f}_`))),
    ...KINDS.flatMap((k) => Object.entries(UNIT_FRAMES).flatMap(([act, count]) => ['front', 'back', 'left'].flatMap(
      (d) => Array.from({ length: count }, (_, f) => loadTeam(`${k}_${act}_${d}_${f + 1}`, `${k}_${act}_${d}_${f + 1}_`))))),
    ...['hit', 'dust', 'win', 'lose', 'draw'].map(async (n) => { images[n] = await loadImage(`svg/${n}.svg`); }),
    ...miner.map((n) => loadTeam(n, n + '_')),
  ]);
}

function ellipse(x, y, r) {
  ctx.beginPath();
  ctx.ellipse(x, y * TILT, r, r * TILT, 0, 0, Math.PI * 2);
}

// পায়ের জায়গা (x, y) ধরে ছবি বসায়
function sprite(img, x, y, size) {
  ctx.drawImage(img, x - size / 2, y * TILT - size * 0.85, size, size);
}

function draw() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!map) return;
  ctx.lineJoin = 'round'; // নাহলে বাংলা লেখার দাগে কাঁটার মতো খোঁচা বের হয়

  // পুরো মাঠ screen-এ আঁটানো
  const fieldH = map.height * TILT;
  const scale = Math.min(w / map.width, h / (fieldH + HEAD_ROOM * 2));
  const ox = (w - map.width * scale) / 2;
  const oy = (h - fieldH * scale) / 2;
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  ctx.fillStyle = '#7d9a4e';
  ctx.fillRect(0, 0, map.width, fieldH);
  ctx.strokeStyle = '#4b5e2d';
  ctx.lineWidth = 8;
  ctx.strokeRect(0, 0, map.width, fieldH);

  for (const b of map.bases) {
    ellipse(b.statue.x, b.statue.y, 120);
    ctx.fillStyle = COLORS[b.id] + '40';
    ctx.fill();
  }

  if (showRange) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, map.width, fieldH);
    ctx.clip(); // দাগ মাঠের বাইরে যাবে না
    for (const b of map.bases) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = COLORS[b.id];
      ellipse(b.statue.x, b.statue.y, map.statueRange);
      ctx.stroke();
      ctx.setLineDash([16, 12]);
      ellipse(b.statue.x, b.statue.y, map.guardRange);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // পেছনের জিনিস আগে আঁকা হবে
  const things = [];
  for (const [type, x, y] of map.decor) things.push({ img: images[type], x, y, size: SIZES[type] });
  for (const b of map.bases) {
    things.push({ img: images[`statue_${statuePose(b.id)}_${b.id}`], x: b.statue.x, y: b.statue.y, size: SIZES.statue });
    things.push({ img: images.goldmine, x: b.mine.x, y: b.mine.y, size: SIZES.goldmine });
  }
  addMiners(things);
  addCorpses(things);
  next?.u.forEach((list, id) => {
    const k = Math.min(1, (performance.now() - nextAt) / rules.sendMs);
    list.forEach(([x, y, type, uid, hp, b, since]) => {
      const [ox, oy] = prev?.u[id].find((q) => q[3] === uid) || [x, y];
      if (x !== ox || y !== oy) facing.set(uid, direction(x - ox, y - oy));
      things.push({ unit: true, x: ox + (x - ox) * k, y: oy + (y - oy) * k, type, id, hp, uid, b, since, moving: x !== ox || y !== oy });
    });
  });
  things.sort((a, b) => a.y - b.y);
  for (const t of things) {
    if (t.miner) drawMiner(t);
    else if (!t.unit) sprite(t.img, t.x, t.y, t.size);
  }
  // সৈন্য আলাদা করে আঁকা: বড় আগে, ছোট পরে, যাতে ছোটরা ঢাকা না পড়ে
  things.filter((t) => t.unit)
    .sort((a, b) => R_ORDER[b.type] - R_ORDER[a.type] || a.y - b.y)
    .forEach(drawUnit);
  drawArrows();
  drawEffects();
  drawCoins();
  if (next) for (const b of map.bases) {
    if (next.h[b.id] > 0) bar(b.statue.x, b.statue.y * TILT - 125, 120, next.h[b.id]);
  }

  ctx.font = `bold ${Math.max(28, 12 / scale)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#1d2418';
  ctx.fillStyle = '#fff';
  for (const b of map.bases) {
    const y = b.statue.y * TILT + 28;
    const label = nameOf(b.id) + (b.id === ME ? ' (আপনি)' : room?.seats[b.id] === 1 ? '' : ' (bot)');
    ctx.strokeText(label, b.statue.x, y);
    ctx.fillText(label, b.statue.x, y);
  }
  if (next && (next.w !== -1 || next.h[ME] <= 0)) { // ফলাফল
    const text = next.w === ME ? 'আপনি জিতেছেন!' : next.w === -2 ? 'ড্র' : next.h[ME] <= 0 ? 'আপনি বাদ পড়েছেন' : nameOf(next.w) + ' জিতেছে';
    ctx.font = 'bold 90px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 12;
    const sign = next.w === ME ? 'win' : next.w === -2 ? 'draw' : 'lose';
    ctx.drawImage(images[sign], map.width / 2 - 80, fieldH / 2 - 220, 160, 160);
    ctx.strokeText(text, map.width / 2, fieldH / 2);
    ctx.fillText(text, map.width / 2, fieldH / 2);
  }
}

// server-এর দুই অবস্থার মাঝের জায়গা হিসাব করে মজুর সাজায়
function addMiners(things) {
  if (!next) return;
  const now = performance.now();
  const k = Math.min(1, (now - nextAt) / rules.sendMs);
  next.m.forEach((list, id) => {
    const base = map.bases[id];
    list.forEach(([x, y, act, mid, hp], i) => {
      const old = prev?.m[id].find((q) => q[3] === mid) || [x, y];
      let dx = x - old[0];
      let dy = y - old[1];
      let name = ACTS[act];
      if (name === 'mine') {            // খোঁড়ার সময় মুখ খনির দিকে
        dx = base.mine.x - x;
        dy = base.mine.y - y;
      } else if (!dx && !dy) {          // থেমে আছে বা সবে এসেছে
        name = 'idle';
        dy = 1;
      }
      const [dir, flip] = direction(dx, dy);
      facing.set(mid, [dir, flip]);
      const speed = name === 'mine' ? 180 : 140;
      const frame = (Math.floor(now / speed) + i) % FRAMES[name] + 1;
      things.push({
        miner: true, flip, hp,
        img: images[`miner_${name}_${dir}_${frame}_${id}`],
        x: old[0] + (x - old[0]) * k,
        y: old[1] + (y - old[1]) * k,
      });
    });
  });
}

// নড়ার দিক থেকে ছবির দিক। ডান দিক মানে বাম দিকের ছবি উল্টানো
function direction(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) return ['left', dx > 0];
  return [dy < 0 ? 'back' : 'front', false];
}

function statuePose(id) {
  const life = next ? next.h[id] : 1;
  if (life <= 0) return 'broken';
  const shot = shots.findLast((s) => s.id === id);
  const age = shot ? performance.now() - shot.at : Infinity;
  if (life < 0.5) return 'damaged';
  if (age < DRAW_MS) return 'shoot_1';
  return age < DRAW_MS + FLY_MS ? 'shoot_2' : 'idle';
}

// ধনুক টানার পরে তীরটা লক্ষ্যের দিকে উড়ে যায়
function drawArrows() {
  const now = performance.now();
  while (shots.length && now - shots[0].at > DRAW_MS + FLY_MS) shots.shift();
  for (const s of shots) {
    const k = (now - s.at - DRAW_MS) / FLY_MS;
    if (k < 0) continue;
    const from = map.bases[s.id].statue;
    const x0 = from.x + 20;
    const y0 = from.y * TILT - 75;
    const x1 = s.x;
    const y1 = s.y * TILT - 15;
    ctx.save();
    ctx.translate(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
    ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
    ctx.drawImage(images.arrow, -22, -22, 44, 44);
    ctx.restore();
  }
}

// মরা মজুর: ৩টা ছবি পরপর, তারপর মিলিয়ে যায়
function addCorpses(things) {
  const now = performance.now();
  while (corpses.length && now - corpses[0].at > 1600) corpses.shift();
  for (const c of corpses) {
    const age = now - c.at;
    const frame = Math.min(3, Math.floor(age / 200) + 1);
    const [dir, flip] = c.face;
    things.push({
      miner: true, flip, hp: 1, x: c.x, y: c.y,
      img: images[`${c.kind || 'miner'}_death_${dir}_${frame}_${c.id}`],
      size: c.size,
      alpha: Math.min(1, (1600 - age) / 400),
    });
  }
}

// পায়ের অবস্থান canvas-এর ৪৮ ভাগের ৪৪-এ। ডান দিক মানে বাম দিকের ছবি উল্টানো
function drawMiner({ img, x, y, flip, hp, alpha = 1, size = SIZES.miner }) {
  bar(x, y * TILT - size * 0.84, size / 2, hp);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y * TILT);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -size / 2, -size * (44 / 48), size, size);
  ctx.restore();
}

// অবস্থা অনুযায়ী ছবি: আঘাত, হাঁটা, নাহলে দাঁড়ানো
function drawUnit({ x, y, type, id, hp, uid, b, since, moving }) {
  const size = UNIT_SIZE[type];
  if (id === ME && b === battalion) { // বাছাই করা দলের গোল দাগ
    ellipse(x, y, size * 0.27);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  const [dir, flip] = facing.get(uid) || ['front', false];
  let act = 'idle';
  let frame = 1;
  if (since >= 0) { act = 'attack'; frame = Math.min(3, Math.floor(since / 2) + 1); }
  else if (moving) { act = 'walk'; frame = (Math.floor(performance.now() / 140) + uid) % 4 + 1; }
  drawMiner({ img: images[`${KINDS[type]}_${act}_${dir}_${frame}_${id}`], x, y, flip, hp, size });
}

// আঘাতের ঝলক আর পড়ে যাওয়ার ধুলো, অল্পক্ষণ থেকে মিলিয়ে যায়
function drawEffects() {
  const now = performance.now();
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i];
    const age = (now - e.at) / e.life;
    if (age >= 1) { effects.splice(i, 1); continue; }
    if (age < 0) continue;
    ctx.globalAlpha = 1 - age;
    ctx.drawImage(images[e.img], e.x - e.size / 2, e.y * TILT - e.size * 0.7, e.size, e.size);
    ctx.globalAlpha = 1;
  }
}

// life bar: পুরো থাকলে দেখানো হয় না
function bar(x, y, w, hp) {
  if (hp >= 1) return;
  ctx.fillStyle = '#1d2418';
  ctx.fillRect(x - w / 2 - 2, y - 2, w + 4, 10);
  ctx.fillStyle = hp > 0.35 ? '#7fe05a' : '#ff5a45';
  ctx.fillRect(x - w / 2, y, w * Math.max(0, hp), 6);
}

function drawCoins() {
  const now = performance.now();
  while (coins.length && now - coins[0].at > 900) coins.shift();
  const s = map.bases[ME].statue;
  for (const c of coins) {
    const age = (now - c.at) / 900;
    const y = s.y * TILT - 120 - age * 40;
    ctx.globalAlpha = 1 - age * age;
    ctx.drawImage(images.coin, s.x - SIZES.coin, y - SIZES.coin / 2, SIZES.coin, SIZES.coin);
    ctx.font = 'bold 32px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#1d2418';
    ctx.fillStyle = '#ffd84f';
    ctx.strokeText('+' + bn(c.amount), s.x + 4, y);
    ctx.fillText('+' + bn(c.amount), s.x + 4, y);
    ctx.globalAlpha = 1;
  }
}

function showState() {
  const count = next ? next.m[ME].length : 0;
  goldEl.textContent = bn(next ? next.g : 0);
  minersEl.textContent = `${bn(count)}/${bn(rules?.max ?? 8)}`;
  const online = socket?.readyState === WebSocket.OPEN && !!next && next.w === -1 && next.h[ME] > 0;
  if (next && socket?.readyState === WebSocket.OPEN) {
    statusEl.textContent = `${room?.code ?? ''} · সময় ${bn(Math.floor(next.left / 60))}:${next.left % 60 < 10 ? '০' : ''}${bn(next.left % 60)}`;
  }
  // নতুন ম্যাচ শুধু host: খেলা শেষে, বা একা খেললে যেকোনো সময়
  const alone = !!room && room.seats.filter(Boolean).length === 1;
  restartBtn.hidden = !room || room.host !== ME || !(alone || (!!next && next.w !== -1));
  lobbyBtn.hidden = restartBtn.hidden;
  buyBtn.disabled = !online || !next || next.g < rules.cost || count >= rules.max;

  const used = [0, 0, 0];
  for (const [, , type, , , b] of next?.u[ME] ?? []) used[b] += rules.units[type].size;
  for (const btn of battalionBtns) {
    const i = Number(btn.dataset.b);
    btn.textContent = `দল ${bn(i + 1)}: ${bn(used[i])}/${bn(room?.settings.slots ?? 20)}`;
  }
  const foes = [0, 1, 2, 3].filter((i) => i !== ME);
  orderBtns.forEach((btn, i) => {
    if (btn.dataset.order !== '0') return;
    btn.dataset.target = foes[i];
    btn.querySelector('small').textContent = nameOf(foes[i]);
  });
  for (const btn of orderBtns) {
    const order = Number(btn.dataset.order);
    const target = Number(btn.dataset.target);
    const now = next?.o[battalion];
    btn.hidden = !!map && target >= map.players;
    btn.disabled = !online || (order === 0 && next.h[target] <= 0);
    btn.setAttribute('aria-pressed', String(!!now && now[0] === order && now[1] === target));
  }
  for (const btn of armyBtns) {
    const u = rules?.units[btn.dataset.type];
    btn.disabled = !online || !next || next.g < u.cost || used[battalion] + u.size > room.settings.slots;
  }
}

function send(msg) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
}

// পাতা refresh হলেও জায়গা ফিরে পাওয়ার চাবি। tab-এ একটা, আর tab বন্ধ হলে ফেরার জন্য আরেকটা
function readSeat(store) {
  try { return JSON.parse(window[store].getItem('war-seat')); } catch { return null; }
}
function saveSeat(seat) {
  for (const store of ['sessionStorage', 'localStorage']) {
    try {
      if (seat) window[store].setItem('war-seat', JSON.stringify(seat));
      else window[store].removeItem('war-seat');
    } catch { /* storage বন্ধ থাকলে কিছু হবে না */ }
  }
}

// menu, lobby না মাঠ
function showScreen() {
  const inGame = !!room?.started && !!map;
  document.body.classList.toggle('menu', !inGame);
  $('home').hidden = !!room;
  $('lobby').hidden = !room || inGame;
  const old = readSeat('localStorage');
  $('resumeBtn').hidden = !old;
  if (old) $('resumeBtn').textContent = `আগের room-এ ফেরো (${old.code})`;
}

function showLobby() {
  $('code').textContent = room.code;
  $('seats').replaceChildren(...room.seats.map((state, i) => {
    const li = document.createElement('li');
    li.style.borderColor = COLORS[i];
    const status = i === ME ? 'আপনি' : ['খালি (bot খেলবে)', 'যুক্ত আছে', 'offline'][state];
    const name = room.names[i] ? ` · ${room.names[i]}` : '';
    li.textContent = `${NAMES[i]}${name}: ${status}`;
    return li;
  }));
  $('startBtn').hidden = room.host !== ME;
  // লেখার মাঝখানে server-এর বার্তা এলে ঘরের লেখা মুছবে না
  const fill = (id, value) => { if (document.activeElement !== $(id)) $(id).value = value; };
  fill('lobbyName', room.names[ME]);
  for (const key of ['minutes', 'slots']) {
    const input = $(`${key}Input`);
    [input.min, input.max] = rules[`${key}Range`];
    input.disabled = room.host !== ME;
    fill(`${key}Input`, room.settings[key]);
  }
  $('lobbyHint').textContent = room.host === ME ? 'খালি জায়গায় bot খেলবে।' : 'host শুরু করার অপেক্ষা…';
}

function reset() {
  room = map = prev = next = null;
  ME = 0;
  coins.length = 0;
}

// সৈন্যের কার্ড: সংখ্যা আসে server থেকে, তাই খেলার সাথে সবসময় মেলে
const UNIT_INFO = [
  { name: 'সৈনিক', shape: '●', good: 'অশ্বারোহী', bad: 'যুদ্ধহাতি' },
  { name: 'তীরন্দাজ', shape: '▲', good: 'যুদ্ধহাতি', bad: 'অশ্বারোহী' },
  { name: 'অশ্বারোহী', shape: '◆', good: 'তীরন্দাজ', bad: 'সৈনিক' },
  { name: 'যুদ্ধহাতি', shape: '■', good: 'সৈনিক', bad: 'তীরন্দাজ' },
];
const num = (n) => n.toLocaleString('bn-BD', { useGrouping: false, maximumFractionDigits: 1 });

function showUnitCards() {
  document.getElementById('unitCards').innerHTML = rules.units.map((u, i) => {
    const info = UNIT_INFO[i];
    const rows = [
      ['দাম', num(u.cost)], ['জায়গা', num(u.size)], ['life', num(u.life)],
      ['আঘাত', num(u.hit)], ['কত সেকেন্ডে একবার', num(u.every * rules.tickMs / 1000)],
      ['গতি', num(u.speed)], ['আঘাতের দূরত্ব', num(u.range)],
    ];
    const statue = u.statue ? `, মূর্তি (${num(u.statue)} গুণ)` : '';
    return `<section class="card"><h4><img src="svg/${KINDS[i]}_idle_front_1.svg" width="40" height="40" alt=""> ${info.name}</h4>
      <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <p>প্রিয় target: <b>${info.good}</b> (${num(rules.bonus)} গুণ আঘাত)${statue}</p>
      <p>সাবধান: <b>${info.bad}</b></p></section>`;
  }).join('');
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}`);
  socket = ws;
  ws.onopen = () => {
    statusEl.textContent = 'server যুক্ত আছে';
    const seat = readSeat('sessionStorage');
    if (seat) send({ t: 'rejoin', ...seat });
  };
  ws.onmessage = (e) => {
    heardAt = performance.now();
    const msg = JSON.parse(e.data);
    if (msg.t === 'hello') {
      rules = msg.rules;
      showUnitCards();
    } else if (msg.t === 'room') {
      room = msg;
      ME = msg.you;
      saveSeat({ code: msg.code, token: msg.token });
      $('notice').textContent = '';
      if (!msg.started) { // lobby-তে ফিরলে পুরনো মাঠ মুছে যায়
        map = prev = next = null;
        coins.length = 0;
        statusEl.textContent = 'server যুক্ত আছে';
      }
      for (const [cls, key] of [['setMinutes', 'minutes'], ['setSlots', 'slots']]) {
        for (const el of document.querySelectorAll(`.${cls}`)) el.textContent = bn(msg.settings[key]);
      }
      showLobby();
      showScreen();
      showState();
    } else if (msg.t === 'map') {    // নতুন ম্যাচ
      shots.length = corpses.length = effects.length = 0;
      facing.clear();
      map = msg.map;
      prev = next = null;
      coins.length = 0;
      showScreen();
      showState();
    } else if (msg.t === 's') {
      // কেনার সময় সোনা কমে, তাই শুধু বাড়লে চিহ্ন দেখানো হয়
      if (next && msg.g > next.g) coins.push({ at: performance.now(), amount: msg.g - next.g });
      prev = next;
      next = msg;
      // একই তীর যেন দুইবার না আসে (কেনার সাথে সাথেও data আসে)
      for (const [id, x, y] of msg.a) {
        if (!shots.some((s) => s.id === id && performance.now() - s.at < 500)) shots.push({ id, x, y, at: performance.now() });
      }
      // আগে ছিল, এখন নেই: সেই মজুর মারা গেছে
      prev?.m.forEach((list, id) => {
        if (msg.h[id] <= 0) return;
        for (const [x, y, , mid] of list) {
          if (!msg.m[id].some((q) => q[3] === mid)) corpses.push({ x, y, id, face: facing.get(mid) || ['front', false], at: performance.now() });
        }
      });
      // সৈন্য: life কমলে ঝলক, না থাকলে পড়ে যাওয়া আর ধুলো
      prev?.u.forEach((list, id) => {
        if (msg.h[id] <= 0) return;
        for (const [x, y, type, uid, hp] of list) {
          const now = msg.u[id].find((q) => q[3] === uid);
          const at = performance.now();
          if (now) {
            if (now[4] < hp) effects.push({ img: 'hit', x: now[0], y: now[1], size: 22, at, life: 180 });
            continue;
          }
          corpses.push({ x, y, id, kind: KINDS[type], size: UNIT_SIZE[type], face: facing.get(uid) || ['front', false], at });
          effects.push({ img: 'dust', x, y, size: UNIT_SIZE[type] * 0.8, at: at + 350, life: 500 });
        }
      });
      nextAt = performance.now();
      showState();
    } else if (msg.t === 'fail') {
      if (msg.why === 'expired') saveSeat(null);
      reset();
      showScreen();
      statusEl.textContent = 'server যুক্ত আছে';
      $('notice').textContent = {
        none: 'এই code-এর কোনো room নেই।', full: 'room ভরে গেছে।', playing: 'খেলা শুরু হয়ে গেছে।',
        busy: 'এখন নতুন room বানানো যাচ্ছে না, একটু পরে চেষ্টা করুন।', expired: 'আগের room আর নেই।',
      }[msg.why];
    } else if (msg.t === 'left') {
      saveSeat(null);
      reset();
      showScreen();
      statusEl.textContent = 'server যুক্ত আছে';
    } else if (msg.t === 'gone') {   // এই জায়গা অন্য tab-এ খোলা হয়েছে
      try { sessionStorage.removeItem('war-seat'); } catch { /* ঠিক আছে */ }
      reset();
      showScreen();
      $('notice').textContent = 'এই খেলা অন্য জায়গায় খোলা হয়েছে।';
    }
  };
  ws.onclose = () => {
    statusEl.textContent = 'সংযোগ নেই, আবার চেষ্টা হচ্ছে…';
    showState();
    setTimeout(connect, 2000);
  };
}

// ফোনের network বদলালে সংযোগ টের না পেয়ে মরে যেতে পারে, মাঠ তখন আটকে থাকে।
// খেলার মধ্যে ৬ সেকেন্ড কোনো data না এলে নতুন করে যুক্ত হয়
let heardAt = 0;
setInterval(() => {
  if (next?.w !== -1 || socket?.readyState !== WebSocket.OPEN || performance.now() - heardAt < 6000) return;
  socket.onmessage = socket.onclose = null;
  socket.close();
  statusEl.textContent = 'সংযোগ নেই, আবার চেষ্টা হচ্ছে…';
  connect();
}, 2000);

for (const btn of sizeBtns) {
  btn.addEventListener('click', () => {
    players = Number(btn.dataset.players);
    for (const b of sizeBtns) b.setAttribute('aria-pressed', String(b === btn));
  });
}
// নাম browser-এ মনে রাখা হয়
function myName() {
  return $('nameInput').value.trim();
}
function keepName(name) {
  $('nameInput').value = name;
  try { localStorage.setItem('war-name', name); } catch { /* storage বন্ধ থাকলে মনে থাকবে না */ }
}
try { $('nameInput').value = localStorage.getItem('war-name') || ''; } catch { /* ঠিক আছে */ }
$('nameInput').addEventListener('change', () => keepName(myName()));
$('lobbyName').addEventListener('change', () => {
  keepName($('lobbyName').value.trim());
  send({ t: 'name', name: myName() });
});
for (const key of ['minutes', 'slots']) {
  $(`${key}Input`).addEventListener('change', (e) => {
    const value = Math.round(Number(e.target.value));
    e.target.blur(); // server-এর ঠিক করা সংখ্যা বসবে
    e.target.value = room.settings[key];
    if (value > 0) send({ t: 'settings', [key]: value });
  });
}
lobbyBtn.addEventListener('click', () => {
  if (next?.w !== -1 || confirm('চলতি খেলা বাদ দিয়ে lobby-তে যাবেন?')) send({ t: 'lobby' });
});
$('createBtn').addEventListener('click', () => send({ t: 'create', players, name: myName() }));
$('joinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length === 4) send({ t: 'join', code, name: myName() });
  else $('notice').textContent = '৪ অক্ষরের code লিখুন।';
});
$('resumeBtn').addEventListener('click', () => {
  const seat = readSeat('localStorage');
  if (seat) send({ t: 'rejoin', ...seat });
});
$('startBtn').addEventListener('click', () => send({ t: 'start' }));
$('lobbyExit').addEventListener('click', () => send({ t: 'leave' }));
$('exitBtn').addEventListener('click', () => {
  if (next?.w !== -1 || confirm('খেলা ছেড়ে বের হবেন? আপনার জায়গায় bot খেলবে।')) send({ t: 'leave' });
});
$('copyBtn').addEventListener('click', async () => {
  const link = `${location.origin}/?room=${room.code}`;
  try {
    await navigator.clipboard.writeText(link);
    $('copyBtn').textContent = 'copy হয়েছে';
    setTimeout(() => { $('copyBtn').textContent = 'link copy করো'; }, 2000);
  } catch { // http-তে copy চলে না, তখন link দেখানো হয়
    prompt('এই link পাঠান:', link);
  }
});
// link থেকে এলে code বসানো থাকে
$('codeInput').value = (new URLSearchParams(location.search).get('room') || '').slice(0, 4).toUpperCase();
showScreen();

const rulesBox = document.getElementById('rulesBox');
document.getElementById('rulesBtn').addEventListener('click', () => rulesBox.showModal());
document.getElementById('rulesClose').addEventListener('click', () => rulesBox.close());

rangeBtn.addEventListener('click', () => {
  showRange = !showRange;
  rangeBtn.setAttribute('aria-pressed', String(showRange));
  draw();
});

buyBtn.addEventListener('click', () => send({ t: 'buy' }));
for (const btn of orderBtns) {
  btn.addEventListener('click', () => send({
    t: 'order', b: battalion, order: Number(btn.dataset.order), target: Number(btn.dataset.target),
  }));
}
for (const btn of armyBtns) {
  btn.addEventListener('click', () => send({ t: 'army', type: Number(btn.dataset.type), b: battalion }));
}
for (const btn of battalionBtns) {
  btn.addEventListener('click', () => {
    battalion = Number(btn.dataset.b);
    for (const x of battalionBtns) x.setAttribute('aria-pressed', String(x === btn));
    showState();
  });
}
restartBtn.addEventListener('click', () => {
  // ফোনে ভুল করে আঙুল লাগলে চলতি খেলা যেন মুছে না যায়
  if (next?.w !== -1 || confirm('চলতি খেলা বাদ দিয়ে নতুন করে শুরু করবেন?')) send({ t: 'start' });
});

function loop() {
  draw();
  requestAnimationFrame(loop);
}

new ResizeObserver(draw).observe(document.getElementById('stage'));

loadAll()
  .then(() => { connect(); loop(); })
  .catch(() => { statusEl.textContent = 'ছবি load হয়নি, page refresh করুন'; });
