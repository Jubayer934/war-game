// custom room: কে কোন ঘাঁটিতে, ম্যাচ চালানো, offline হলে bot
// conn = { send(obj), close() }, তাই network ছাড়াও test করা যায়
const crypto = require('crypto');
const { maps } = require('./map');
const { Match } = require('./match');
const { Bot } = require('./bot');
const R = require('./rules');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // O, 0, I, 1 বাদ, গুলিয়ে যায়
const MAX_ROOMS = 50;
const EMPTY_MS = 5 * 60 * 1000;  // কেউ না থাকলে এতক্ষণ পরে room মোছা হয়
const HOLD_MS = 3 * 60 * 1000;   // খেলার বাইরে offline হলে জায়গা এতক্ষণ রাখা থাকে

const RULES = {
  max: R.MINER_MAX, sendMs: R.TICK_MS * R.SEND_EVERY,
  units: R.UNITS, slots: R.BATTALION_SLOTS, bonus: R.BONUS, tickMs: R.TICK_MS,
};

const rooms = new Map();

class Room {
  constructor(code, size, income, cost) {
    this.code = code;
    this.income = income;
    this.cost = cost;
    this.seats = Array(size).fill(null); // { token, conn, goneAt }
    this.match = null;
    this.bots = new Map();               // ঘাঁটির নম্বর -> Bot
    this.timer = null;
    this.emptyTimer = null;
  }

  get playing() {
    return !!this.match && this.match.winner === -1;
  }

  // প্রথম যে online আছে সে host
  get host() {
    return this.seats.findIndex((s) => s?.conn);
  }

  humans() {
    return this.seats.filter((s) => s?.conn).length;
  }

  // খেলার বাইরে অনেকক্ষণ offline থাকা জায়গা খালি করা
  prune() {
    if (this.playing) return;
    this.seats = this.seats.map((s) => (s && !s.conn && Date.now() - s.goneAt > HOLD_MS ? null : s));
  }

  // সবাইকে room-এর অবস্থা জানানো
  tell() {
    this.seats.forEach((s, id) => s?.conn?.send({
      t: 'room', code: this.code, income: this.income, cost: this.cost, you: id, host: this.host, token: s.token,
      // 0 খালি, 1 online, 2 offline
      seats: this.seats.map((x) => (!x ? 0 : x.conn ? 1 : 2)),
      started: !!this.match && !s.fresh,
    }));
  }

  sendMap(id) {
    const conn = this.seats[id]?.conn;
    if (!conn || !this.match || this.seats[id].fresh) return;
    conn.send({ t: 'map', map: this.match.map });
    conn.send(this.match.snapshot(id));
  }

  sendState(id) {
    this.seats[id]?.conn?.send(this.match.snapshot(id));
  }

  // online থাকলে মানুষ, নাহলে bot
  syncBots() {
    if (!this.match) return;
    this.seats.forEach((s, id) => {
      if (s?.conn) this.bots.delete(id);
      else if (!this.bots.has(id)) this.bots.set(id, new Bot(this.match, id));
    });
  }

  sit(seat, conn) {
    const id = this.seats.indexOf(seat);
    seat.conn = conn;
    clearTimeout(this.emptyTimer);
    this.syncBots();
    this.tell();
    this.sendMap(id);
  }

  join(conn) {
    this.prune();
    if (this.playing) return null;
    const id = this.seats.indexOf(null);
    if (id < 0) return null;
    // fresh: শেষ হওয়া ম্যাচের পরে এলে পুরনো ফল না দেখে lobby-তে থাকে
    const seat = { token: crypto.randomBytes(12).toString('hex'), conn: null, goneAt: 0, fresh: !!this.match };
    this.seats[id] = seat;
    this.sit(seat, conn);
    return seat;
  }

  rejoin(conn, token) {
    const seat = this.seats.find((s) => s && s.token === token);
    if (!seat) return null;
    if (seat.conn && seat.conn !== conn) { // একই খেলোয়াড় অন্য জায়গা থেকে এলে পুরনোটা বন্ধ
      seat.conn.send({ t: 'gone' });
      seat.conn.close();
    }
    this.sit(seat, conn);
    return seat;
  }

  // leave = true মানে নিজে বের হলো, false মানে সংযোগ কেটেছে
  drop(conn, leave) {
    const id = this.seats.findIndex((s) => s?.conn === conn);
    if (id < 0) return;
    if (leave) this.seats[id] = null;
    else Object.assign(this.seats[id], { conn: null, goneAt: Date.now() });
    // সবাই নিজে বের হলে কেউ ফিরবে না, তাই room সাথে সাথে মোছা (নাহলে ৫০টা room-এর সীমা ভরে যায়)
    if (this.seats.every((s) => !s)) return this.close();
    this.syncBots();
    this.tell();
    if (!this.humans()) {
      clearTimeout(this.emptyTimer);
      this.emptyTimer = setTimeout(() => this.close(), EMPTY_MS);
      this.emptyTimer.unref?.();
    }
  }

  // শুধু host। খেলা চলার সময় নতুন ম্যাচ কেবল তখনই, যখন সে একা মানুষ
  start(conn) {
    const id = this.seats.findIndex((s) => s?.conn === conn);
    if (id < 0 || id !== this.host) return;
    if (this.playing && this.seats.filter(Boolean).length > 1) return;
    this.prune();
    clearInterval(this.timer);
    for (const s of this.seats) if (s) s.fresh = false;
    this.match = new Match(maps[this.seats.length], this.income, this.cost);
    this.bots.clear();
    this.syncBots();
    this.tell();
    this.seats.forEach((_, i) => this.sendMap(i));
    this.run();
  }

  run() {
    const match = this.match;
    let last = Date.now();
    let spare = 0;
    this.timer = setInterval(() => {
      const now = Date.now();
      spare = Math.min(spare + now - last, 2000); // timer দেরি করলেও সময় ঠিক থাকে
      last = now;
      while (spare >= R.TICK_MS) {
        spare -= R.TICK_MS;
        match.step();
        for (const bot of this.bots.values()) bot.step();
        if (match.tick % R.SEND_EVERY === 0 || match.winner !== -1) this.seats.forEach((_, i) => this.sendState(i));
        if (match.winner !== -1) { clearInterval(this.timer); this.ended(); break; }
      }
    }, R.TICK_MS);
  }

  // অফলাইন জায়গার ৩ মিনিট গোনা হয় ম্যাচ শেষ হওয়ার পর থেকে
  ended() {
    for (const s of this.seats) if (s && !s.conn) s.goneAt = Date.now();
  }

  // খেলোয়াড়ের হুকুম
  act(conn, msg) {
    const id = this.seats.findIndex((s) => s?.conn === conn);
    const m = this.match;
    if (id < 0 || !m) return;
    const done = (msg.t === 'buy' && m.buyMiner(id))
      || (msg.t === 'army' && m.buyUnit(id, msg.type, msg.b))
      || (msg.t === 'order' && m.command(id, msg.b, msg.order, msg.target));
    if (done) this.sendState(id);
  }

  close() {
    clearInterval(this.timer);
    clearTimeout(this.emptyTimer);
    rooms.delete(this.code);
  }
}

function create(size, income, cost) {
  if (![2, 3, 4].includes(size) || rooms.size >= MAX_ROOMS) return null;
  let code;
  do {
    code = Array.from({ length: 4 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
  } while (rooms.has(code));
  const pick = (v, list, usual) => (list.includes(v) ? v : usual);
  const room = new Room(code, size,
    pick(income, R.INCOMES, R.MINER_INCOME),
    pick(cost, R.COSTS, R.MINER_COST));
  rooms.set(code, room);
  return room;
}

module.exports = { rooms, create, RULES };
