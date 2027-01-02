// কম্পিউটার খেলোয়াড় (game-plan.md-এর "Bot" অংশের ৭টা নিয়ম)
// bot খেলোয়াড়ের মতোই buyMiner, buyUnit আর command চালায়, তাই বাড়তি সোনা বা শক্তি পায় না
const R = require('./rules');
const { Match } = require('./match');

const EVERY = 30;          // প্রতি ৩ সেকেন্ডে সিদ্ধান্ত
// দলের জায়গার অনুপাতে (২০ জায়গায় ৮, ১৬, ১২)
const GUARD_FIRST = 0.4;    // আক্রমণের দল ভরার আগে দল ১-এ এতটা
const ATTACK_FILL = 0.8;    // দল ২ আর ৩-এ অন্তত এতটা ভরলে আক্রমণ
const MORE_MINERS_AT = 0.6; // সেনা এতটা হলে মজুর ৮ জন

class Bot {
  constructor(match, id) {
    this.match = match;
    this.id = id;
    this.bought = 0;   // কতগুলো সৈন্য কিনল (মেশানোর হিসাব)
    this.wave = null;  // চলতি আক্রমণে যাওয়া সৈন্যদের id
  }

  part(ratio) {
    return Math.round(this.match.slots * ratio);
  }

  get me() {
    return this.match.players[this.id];
  }

  // প্রতি tick-এ ডাকা হয়
  step() {
    const m = this.match;
    if (m.tick % EVERY !== 0 || m.winner !== -1 || this.me.life <= 0) return;
    const threat = this.threat();
    const danger = threat > 0;
    this.shop(danger);
    if (danger) this.defend(threat);      // নিয়ম ১
    else this.attack();             // নিয়ম ৩, ৫, ৬, ৭
  }

  enemies() {
    return this.match.players.filter((p, i) => i !== this.id && p.life > 0);
  }

  // নিজের পাহারার এলাকায় শত্রু সৈন্য কত জায়গার
  threat() {
    const statue = this.me.base.statue;
    return this.enemies().flatMap((p) => p.units)
      .filter((u) => Match.dist(statue, u) <= this.match.map.guardRange)
      .reduce((n, u) => n + R.UNITS[u.type].size, 0);
  }

  used(b) {
    return this.me.units.reduce((n, u) => (u.b === b ? n + R.UNITS[u.type].size : n), 0);
  }

  // কোন দলে রাখা যাবে (জায়গা না থাকলে -1)
  slotFor(size) {
    const free = (b) => this.used(b) + size <= this.match.slots;
    if (this.used(0) < this.part(GUARD_FIRST) && free(0)) return 0;
    // দল ২ আর ৩: যেটায় কম আছে সেটা আগে
    const attackers = [1, 2].filter((b) => this.used(b) < this.part(ATTACK_FILL) && free(b))
      .sort((a, b) => this.used(a) - this.used(b));
    if (attackers.length) return attackers[0];
    return [0, 1, 2].find(free) ?? -1;
  }

  // নিয়ম ৪: শত্রুর সবচেয়ে বেশি থাকা সৈন্যের উল্টোটা ৩ বারের ২ বার, ১ বার অন্য কিছু
  nextType() {
    const count = R.UNITS.map(() => 0);
    for (const p of this.enemies()) for (const u of p.units) count[u.type]++;
    const most = Math.max(...count);
    if (!most) return [0, 1, 2][this.bought % 3];
    const best = R.UNITS.findIndex((u) => u.beats === count.indexOf(most));
    if (this.bought % 3 !== 2) return best;
    const others = [0, 1, 2, 3].filter((t) => t !== best);
    return others[Math.floor(this.bought / 3) % others.length];
  }

  shop(danger) {
    const p = this.me;
    const slots = this.used(0) + this.used(1) + this.used(2);
    // নিয়ম ২: আগে ৬ জন মজুর, সেনা বাড়লে ৮ জন। শত্রু ঘরে এলে আগে সৈন্য
    const want = slots >= this.part(MORE_MINERS_AT) ? R.MINER_MAX : 6;
    if (!danger && p.miners.length < want) {
      while (p.miners.length < want && this.match.buyMiner(this.id));
      if (p.miners.length < want) return; // মজুরের জন্য সোনা জমাবে
    }
    for (;;) {
      let type = this.nextType();
      let b = this.slotFor(R.UNITS[type].size);
      if (b < 0) { // বড় সৈন্য আঁটে না, ছোট কিছু নেবে
        type = 0;
        b = this.slotFor(R.UNITS[type].size);
      }
      // সোনা কম থাকলে পছন্দের সৈন্যের জন্য জমাবে
      if (b < 0 || !this.match.buyUnit(this.id, type, b)) return;
      this.bought++;
    }
  }

  order(b, order, target = 0) {
    const [o, t] = this.me.orders[b];
    if (o !== order || t !== target) this.match.command(this.id, b, order, target);
  }

  goHome(b) {
    if (this.me.orders[b][0] !== R.RETREAT) this.order(b, R.RETREAT);
  }

  // দল ১ পাহারা দেয়; ৮ জায়গার শত্রু হলে বাকি দলও ফিরে পাহারা দেয়
  defend(threat) {
    this.order(0, R.GUARD);
    if (threat < 8) return;
    this.wave = null;
    for (const b of [1, 2]) this.order(b, R.GUARD);
  }

  attack() {
    this.order(0, R.RETREAT); // দল ১ ঘরে
    if (this.wave) {
      const alive = this.me.units.filter((u) => this.wave.has(u.id) && u.order[0] === R.ATTACK).length;
      // নিয়ম ৭: দুই-তৃতীয়াংশ মরলে ফেরা (লক্ষ্য ভাঙলেও আক্রমণ শেষ)
      if (alive * 3 > this.wave.size) return;
      this.wave = null;
      for (const b of [1, 2]) this.goHome(b);
      return;
    }
    // আগের আক্রমণের সৈন্য ঘরে না ফেরা পর্যন্ত নতুন আক্রমণ নয়
    const returning = this.me.units.some((u) => u.b !== 0 && Match.dist(u, u.home) > 100);
    if (!returning && this.used(1) >= this.part(ATTACK_FILL) && this.used(2) >= this.part(ATTACK_FILL)) {
      const target = this.pickTarget();
      if (target < 0) return;
      for (const b of [1, 2]) this.match.command(this.id, b, R.ATTACK, target);
      this.wave = new Set(this.me.units.filter((u) => u.b !== 0).map((u) => u.id));
    } else {
      for (const b of [1, 2]) this.goHome(b);
    }
  }

  // নিয়ম ৬: যে মূর্তির life সবচেয়ে কম, সমান হলে যেটা কাছে, তাও সমান হলে ঘড়ির কাঁটার দিকে পরের জন।
  // শেষের নিয়মটা না থাকলে সব bot একই খেলোয়াড়দের আক্রমণ করত
  pickTarget() {
    const mine = this.me.base.statue;
    const n = this.match.players.length;
    const turn = (id) => (id - this.id + n) % n;
    const list = this.match.players
      .map((p, id) => ({ id, life: p.life, d: Math.round(Match.dist(mine, p.base.statue)) }))
      .filter((t) => t.id !== this.id && t.life > 0)
      .sort((a, b) => a.life - b.life || a.d - b.d || turn(a.id) - turn(b.id));
    return list.length ? list[0].id : -1;
  }
}

module.exports = { Bot };
