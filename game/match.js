// একটা ম্যাচ: মজুর আর সোনার হিসাব (সব server-এ)
const R = require('./rules');
const { pathsFor } = require('./path');

const CYCLE = R.GO_TICKS + R.DIG_TICKS + R.BACK_TICKS;
const WALK = 0;   // খালি ঝুড়ি
const CARRY = 1;  // সোনাভরা ঝুড়ি
const DIG = 2;    // গাঁইতি চালানো

// i নম্বর মজুর কোথা থেকে কোথায় যাবে (পাশাপাশি জায়গা করে)
function lane(base, i) {
  const dx = base.mine.x - base.statue.x;
  const dy = base.mine.y - base.statue.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const side = ((i % 4) - 1.5) * 32;   // ডানে-বামে
  const row = Math.floor(i / 4) * 18;  // দ্বিতীয় সারি
  const point = (forward, spread) => ({
    x: base.statue.x + ux * forward - uy * spread,
    y: base.statue.y + uy * forward + ux * spread,
  });
  return {
    home: point(45 + row, side),
    dig: point(len - 35 - row, side),
  };
}

// সেনার খালি ঘর থেকে size টা। আগে পাশাপাশি ঘর খোঁজা হয়, না পেলে যেগুলো খালি
function freeSlots(units, size) {
  const taken = new Set(units.flatMap((u) => u.slots));
  const free = [...Array(R.BATTALION_SLOTS).keys()].filter((i) => !taken.has(i));
  for (let i = 0; i + size <= free.length; i++) {
    if (free[i + size - 1] - free[i] === size - 1) return { slots: free.slice(i, i + size), joined: true };
  }
  return { slots: free.slice(0, size), joined: false };
}

// battalion b-এর জায়গা (বামে, মাঝে বা ডানে): মূর্তির পেছনে, আর পাহারায় মূর্তির সামনে
function post(base, b, slots, guard = false) {
  const dx = base.mine.x - base.statue.x;
  const dy = base.mine.y - base.statue.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  let f = 0;
  let s = 0;
  for (const i of slots) {
    const row = Math.floor(i / 5) * 26;
    f += guard ? 200 - row : -95 - row;
    s += guard ? [-105, 0, 105][b] + ((i % 5) - 2) * 20 : [-150, 0, 150][b] + ((i % 5) - 2) * 28;
  }
  f /= slots.length;
  s /= slots.length;
  return {
    x: Math.round(base.statue.x + ux * f - uy * s),
    y: Math.round(base.statue.y + uy * f + ux * s),
  };
}

// বেঁচে থাকলে কখনো ০ পাঠানো হয় না
const pct = (v) => Math.ceil(v * 100) / 100;

class Match {
  constructor(map, income = R.MINER_INCOME, cost = R.MINER_COST) {
    this.map = map;
    this.paths = pathsFor(map);
    this.income = income;   // প্রতি মজুর প্রতি ৫ সেকেন্ডে
    this.minerCost = cost;  // নতুন মজুরের দাম
    this.tick = 0;
    this.nextId = 0;
    this.winner = -1;   // -1 চলছে, -2 প্রথম স্থান ড্র, নাহলে জয়ীর নম্বর
    this.ranks = null;  // ম্যাচ শেষে: [ঘাঁটি, স্থান, সোনা]
    this.players = map.bases.map((base) => {
      const p = { base, life: R.STATUE_LIFE, gold: R.START_GOLD, miners: [], units: [], orders: [0, 1, 2].map(() => [R.RETREAT, 0]) };
      for (let i = 0; i < R.START_MINERS; i++) this.addMiner(p);
      return p;
    });
  }

  addMiner(p) {
    let slot = 0;
    while (p.miners.some((m) => m.slot === slot)) slot++;
    p.miners.push({ id: this.nextId++, slot, t: 0, life: R.MINER_LIFE, ...lane(p.base, slot) });
  }

  // কিনতে পারলে true
  buyMiner(id) {
    const p = this.players[id];
    if (!p || p.life <= 0 || this.winner !== -1 || p.gold < this.minerCost || p.miners.length >= R.MINER_MAX) return false;
    p.gold -= this.minerCost;
    this.addMiner(p);
    return true;
  }

  // সোনা আর সেনায় জায়গা থাকলে সৈন্য কেনা যায়
  buyUnit(id, type, b) {
    const p = this.players[id];
    const u = Number.isInteger(type) ? R.UNITS[type] : null;
    if (!p || p.life <= 0 || this.winner !== -1 || !u || ![0, 1, 2].includes(b)) return false;
    const mates = p.units.filter((x) => x.b === b);
    const used = mates.reduce((n, x) => n + R.UNITS[x.type].size, 0);
    if (p.gold < u.cost || used + u.size > R.BATTALION_SLOTS) return false;
    p.gold -= u.cost;
    const { slots, joined } = freeSlots(mates, u.size);
    // ছড়ানো ঘর হলে প্রথমটায় দাঁড়ায়, নাহলে অন্যের গায়ে পড়তে পারে
    const home = post(p.base, b, joined ? slots : [slots[0]]);
    // নতুন সৈন্য মূর্তির পেছনে অপেক্ষা করে (ready = ঘরে পৌঁছানো দল)
    p.units.push({ id: this.nextId++, type, b, slots, life: u.life, cd: 0, order: [R.RETREAT, 0], home, goal: home, ...home });
    return true;
  }

  // পুরো সেনাকে হুকুম। আক্রমণে target = শত্রু ঘাঁটির নম্বর
  command(id, b, order, target) {
    const p = this.players[id];
    if (!p || p.life <= 0 || this.winner !== -1 || ![0, 1, 2].includes(b)) return false;
    if (![R.ATTACK, R.GUARD, R.RETREAT].includes(order)) return false;
    const attack = order === R.ATTACK;
    if (attack && (target === id || !Number.isInteger(target) || !(this.players[target]?.life > 0))) return false;
    p.orders[b] = [order, attack ? target : 0];
    p.units.forEach((x, i) => {
      if (x.b !== b) return;
      x.order = [...p.orders[b]];
      if (order === R.RETREAT) { x.goal = x.home; return; }
      if (order === R.GUARD) {
        // ছড়ানো ঘর হলে প্রথমটায় দাঁড়ায়
        const joined = x.slots[x.slots.length - 1] - x.slots[0] === x.slots.length - 1;
        x.goal = post(p.base, b, joined ? x.slots : [x.slots[0]], true);
        return;
      }
      // মূর্তিকে ঘিরে দাঁড়ায়, নিজের ঘাঁটির দিকের পাশে
      const t = this.players[target].base.statue;
      const s = p.base.statue;
      const angle = Math.atan2(s.y - t.y, s.x - t.x) + ((i % 9) - 4) * 0.16;
      const d = R.UNITS[x.type].range + 30;
      x.goal = { x: t.x + Math.cos(angle) * d, y: t.y + Math.sin(angle) * d };
    });
    return true;
  }

  // goal-এর দিকে এক পা, gap দূরত্বে থামে
  static walk(x, goal, speed, gap = 0) {
    const dx = goal.x - x.x;
    const dy = goal.y - x.y;
    const left = Math.hypot(dx, dy) - gap;
    if (left <= 0) return;
    const k = Math.min(left, (speed * R.TICK_MS) / 1000) / (left + gap);
    x.x += dx * k;
    x.y += dy * k;
  }

  static dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  static nearest(from, list) {
    let best = null;
    let d = Infinity;
    for (const t of list) {
      const n = Match.dist(from, t.at);
      if (n < d) { d = n; best = t; }
    }
    return best;
  }

  // মাঠে থাকা সব সৈন্য আর মজুর
  bodies() {
    return this.players.flatMap((p, id) => [
      ...p.units.map((u) => ({ id, unit: u, at: u, obj: u })),
      ...p.miners.filter((m) => !m.hidden).map((m) => {
        const [x, y] = Match.place(m);
        return { id, miner: m, at: { x, y }, obj: m };
      }),
    ]);
  }

  step() {
    if (this.winner !== -1) return;
    this.tick++;
    const all = this.bodies();
    const hits = []; // সব আঘাত একসাথে বসে, কেউ আগে সুবিধা পায় না
    this.shots = []; // এই tick-এ মূর্তির তীর: [ঘাঁটি, x, y]

    this.players.forEach((p, id) => {
      if (p.life <= 0) return;
      const statue = p.base.statue;
      const foes = all.filter((t) => t.id !== id);

      for (const u of p.units) {
        const s = R.UNITS[u.type];
        if (u.cd > 0) u.cd--;
        const [order, target] = u.order;
        let foe = null;
        if (order === R.GUARD) {
          // এলাকার ভেতরের শত্রু, মজুর বা পাহারার সৈন্যকে মারা শত্রু, আর গায়ের কাছে বা নিজের তীরের মধ্যে আসা শত্রু
          const near = Math.max(s.range, R.TOUCH);
          foe = Match.nearest(u, foes.filter((t) => Match.dist(statue, t.at) <= this.map.guardRange
            || Match.dist(u, t.at) <= near
            || (t.unit && t.unit.raid === id && this.tick - t.unit.raidAt <= R.SAFE_TICKS)));
        } else if (order === R.ATTACK) {
          foe = Match.nearest(u, foes.filter((t) => Match.dist(u, t.at) <= Math.max(R.SIGHT, s.range)));
        } else if (Match.dist(u, u.home) < 1) {
          // পেছনে অপেক্ষা: শুধু গায়ের কাছের শত্রু
          foe = Match.nearest(u, foes.filter((t) => Match.dist(u, t.at) <= R.TOUCH));
        }
        // মজুর আক্রান্ত হলে ঘরে থাকা বা ঘরে ফেরার পথের দল নিজে থেকেই তেড়ে যায়
        if (order === R.RETREAT) {
          const raider = Match.nearest(u, foes.filter((t) => t.unit && t.unit.raid === id
            && this.tick - t.unit.minerAt <= R.SAFE_TICKS));
          if (raider) foe = raider;
        }

        let reach = s.range;
        let goal = order === R.RETREAT ? u.home : u.goal;
        if (foe) {
          goal = foe.at;
        } else if (order === R.ATTACK) {
          const enemy = this.players[target];
          reach += R.STATUE_SIZE + 2;
          if (Match.dist(u, enemy.base.statue) <= reach) foe = { statue: enemy, id: target };
        }

        if (foe && (foe.statue || Match.dist(u, foe.at) <= reach)) {
          if (u.cd > 0) continue;
          u.cd = s.every;
          let damage = s.hit;
          if (foe.unit && foe.unit.type === s.beats) damage *= R.BONUS;
          if (foe.statue) damage *= s.statue || 1;
          hits.push({ foe, damage });
          // মজুর বা পাহারার সৈন্যকে মারলে ওই খেলোয়াড়ের পুরো পাহারা একে তাড়া করে
          if (foe.miner || (foe.unit && foe.unit.order[0] === R.GUARD)) { u.raid = foe.id; u.raidAt = this.tick; }
          if (foe.miner) u.minerAt = this.tick;
        } else {
          // রাস্তা আর সেতু ধরে: সোজা পথ খোলা না থাকলে আগে পরের মোড়ে
          const turn = this.paths.next(u, goal, u.id);
          if (turn) Match.walk(u, turn, s.speed);
          else Match.walk(u, goal, s.speed, foe ? reach - 1 : 0);
        }
      }

      if (this.tick % 10 === 0) {
        const foe = Match.nearest(statue, foes.filter((t) => Match.dist(statue, t.at) <= this.map.statueRange));
        if (foe) {
          hits.push({ foe, damage: R.STATUE_HIT });
          this.shots.push([id, Math.round(foe.at.x), Math.round(foe.at.y)]);
        }
      }
      this.work(p, foes);
    });

    for (const { foe, damage } of hits) {
      if (foe.statue) foe.statue.life = Math.max(0, foe.statue.life - damage);
      else foe.obj.life -= damage;
      if (foe.miner) { foe.miner.hurt = true; }
    }
    this.clean();
  }

  // মজুরের কাজ, পালানো আর ফিরে আসা
  work(p, foes) {
    const { statue, mine } = p.base;
    const len = Match.dist(statue, mine);
    const behind = {
      x: statue.x - ((mine.x - statue.x) / len) * 60,
      y: statue.y - ((mine.y - statue.y) / len) * 60,
    };
    for (const m of p.miners) {
      if (m.hurt) {
        const [x, y] = Match.place(m);
        m.away = { x, y };
        m.safe = 0;
        m.hurt = false;
      }
      if (!m.away) {
        m.t++;
        if (m.t === CYCLE) { p.gold += this.income; m.t = 0; }
        continue;
      }
      const danger = foes.some((f) => f.unit
        && (Match.dist(f.at, mine) <= R.DANGER || Match.dist(f.at, m.away) <= R.DANGER));
      m.safe = danger ? 0 : m.safe + 1;
      if (m.safe < R.SAFE_TICKS) {
        Match.walk(m.away, behind, 90); // দৌড়ে পালায়
        m.hidden = Match.dist(m.away, behind) < 1; // পেছনে পৌঁছালে আর লক্ষ্য করা যায় না
      } else {
        m.hidden = false;
        Match.walk(m.away, m.home, 40);
        if (Match.dist(m.away, m.home) < 1) { m.away = null; m.t = 0; }
      }
    }
  }

  // মরা সৈন্য আর ভাঙা মূর্তি সরানো, তারপর ফল ঠিক করা
  clean() {
    this.players.forEach((p, id) => {
      if (p.life <= 0) { p.units = []; p.miners = []; p.out ??= this.tick; } // কখন বাদ পড়ল
      p.units = p.units.filter((u) => u.life > 0);
      p.miners = p.miners.filter((m) => m.life > 0);
      for (const u of p.units) { // লক্ষ্য ভেঙে গেলে ঘরে ফেরে
        if (u.order[0] === R.ATTACK && this.players[u.order[1]].life <= 0) u.order = [R.RETREAT, 0];
      }
      p.orders.forEach(([order], b) => { // আক্রমণে কেউ বেঁচে না থাকলে button "পিছু হটা"-তে ফেরে
        if (order === R.ATTACK && !p.units.some((u) => u.b === b && u.order[0] === R.ATTACK)) p.orders[b] = [R.RETREAT, 0];
      });
    });
    const left = this.players.map((p, id) => (p.life > 0 ? id : -1)).filter((id) => id >= 0);
    if (left.length <= 1 || this.tick >= R.MATCH_TICKS) this.finish();
  }

  // টিকে থাকা খেলোয়াড় আগে, তাদের মধ্যে যার সোনা বেশি। বাদ পড়াদের মধ্যে যে পরে পড়েছে সে আগে
  finish() {
    const key = (p) => [p.life > 0 ? Infinity : p.out, p.gold];
    const order = (a, b) => {
      const x = key(this.players[a]);
      const y = key(this.players[b]);
      return x[0] !== y[0] ? y[0] - x[0] : y[1] - x[1];
    };
    const ids = [...this.players.keys()].sort(order);
    let rank = 1;
    this.ranks = ids.map((id, i) => {
      if (i && order(ids[i - 1], id)) rank = i + 1; // সব সমান হলে একই স্থান
      return [id, rank, this.players[id].gold];
    });
    this.winner = this.ranks.filter((r) => r[1] === 1).length === 1 ? ids[0] : -2;
  }

  // মজুর এখন কোথায় আর কী করছে: [x, y, কাজ]
  static place(m) {
    if (m.away) return [Math.round(m.away.x), Math.round(m.away.y), WALK];
    const mix = (a, b, k) => [Math.round(a.x + (b.x - a.x) * k), Math.round(a.y + (b.y - a.y) * k)];
    if (m.t < R.GO_TICKS) return [...mix(m.home, m.dig, m.t / R.GO_TICKS), WALK];
    const back = m.t - R.GO_TICKS - R.DIG_TICKS;
    if (back < 0) return [...mix(m.home, m.dig, 1), DIG];
    return [...mix(m.dig, m.home, back / R.BACK_TICKS), CARRY];
  }

  // client-কে পাঠানোর ছোট data
  snapshot(id) {
    return {
      t: 's',
      g: this.players[id].gold,
      m: this.players.map((p) => p.miners.map((m) => [...Match.place(m), m.id, pct(m.life / R.MINER_LIFE)])),
      u: this.players.map((p) => p.units.map((x) => [Math.round(x.x), Math.round(x.y), x.type, x.id, pct(x.life / R.UNITS[x.type].life), x.b, x.cd > 0 && R.UNITS[x.type].every - x.cd < 6 ? R.UNITS[x.type].every - x.cd : -1])),
      h: this.players.map((p) => pct(p.life / R.STATUE_LIFE)),
      left: Math.ceil((R.MATCH_TICKS - this.tick) * R.TICK_MS / 1000),
      w: this.winner,
      r: this.ranks,
      o: this.players[id].orders,
      a: this.shots || [],
    };
  }
}

module.exports = { Match };
