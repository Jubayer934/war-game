// রাস্তা আর সেতু ধরে চলা। হাঁটা যায়: রাস্তা, ঘাঁটির খোলা জায়গা আর মাঝের চত্বর।
// পানি পার হওয়া যায় শুধু সেতু দিয়ে। বনে ঢোকা যায় না
const CELL = 10;          // মাঠকে ছোট ঘরে ভাগ করে আগেই হিসাব রাখা হয়
const BASE_OPEN = 280;    // মূর্তির চারপাশে এতটা খোলা (গাছ ২৯০-এর বাইরে)
const EDGE = 40;          // রাস্তা আর সেতুর অর্ধেক চওড়া
const SPREAD = 24;        // এক রাস্তায় সবাই একজনের গায়ে আরেকজন যেন না যায়

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// p থেকে রাস্তার দূরত্ব
function toRoad(p, [ax, ay, bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const k = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - ax - dx * k, p.y - ay - dy * k);
}

// দুই রাস্তা যেখানে কাটে
function cross([ax, ay, bx, by], [cx, cy, dx, dy]) {
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (!d) return null;
  const k = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
  const l = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  if (k < -0.01 || k > 1.01 || l < -0.01 || l > 1.01) return null;
  return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k };
}

function open(map, p) {
  const { x, y, r, moat, bridges } = map.plaza;
  const dx = p.x - x;
  const dy = p.y - y;
  const out = Math.hypot(dx, dy);
  if (out <= r) return true;
  if (out <= moat) { // পানি: শুধু সেতুর ওপর
    return bridges.some((deg) => {
      const a = (deg * Math.PI) / 180;
      return dx * Math.cos(a) + dy * Math.sin(a) > 0
        && Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) <= EDGE;
    });
  }
  return map.bases.some((b) => dist(p, b.statue) <= BASE_OPEN)
    || map.roads.some((road) => toRoad(p, road) <= EDGE);
}

class Paths {
  constructor(map) {
    this.cols = Math.ceil(map.width / CELL);
    this.rows = Math.ceil(map.height / CELL);
    this.grid = new Uint8Array(this.cols * this.rows);
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        this.grid[j * this.cols + i] = open(map, { x: (i + 0.5) * CELL, y: (j + 0.5) * CELL }) ? 1 : 0;
      }
    }

    // মোড়: রাস্তার মাথা আর যেখানে দুই রাস্তা মেশে
    const nodes = [];
    const add = (p) => { if (p && nodes.every((n) => dist(n, p) > 5)) nodes.push(p); };
    map.roads.forEach((a, i) => {
      add({ x: a[0], y: a[1] });
      add({ x: a[2], y: a[3] });
      map.roads.slice(i + 1).forEach((b) => add(cross(a, b)));
    });
    this.nodes = nodes;

    // এক মোড় থেকে আরেক মোড়ে রাস্তা ধরে সবচেয়ে কম দূরত্ব
    const far = nodes.map((_, i) => nodes.map((__, j) => (i === j ? 0 : Infinity)));
    for (const road of map.roads) {
      const on = nodes.map((n, i) => i).filter((i) => toRoad(nodes[i], road) < 5);
      for (const i of on) for (const j of on) far[i][j] = Math.min(far[i][j], dist(nodes[i], nodes[j]));
    }
    for (let k = 0; k < nodes.length; k++) {
      for (let i = 0; i < nodes.length; i++) {
        for (let j = 0; j < nodes.length; j++) far[i][j] = Math.min(far[i][j], far[i][k] + far[k][j]);
      }
    }
    this.far = far;
  }

  walkable(x, y) {
    const i = Math.floor(x / CELL);
    const j = Math.floor(y / CELL);
    return i >= 0 && j >= 0 && i < this.cols && j < this.rows && this.grid[j * this.cols + i] === 1;
  }

  // a থেকে b সোজা যাওয়া যায় কি না। রেখা যত ঘর ছোঁয় সবগুলো দেখা হয়, তাই কোণ কেটে পানি বা বনে ঢোকে না।
  // শুরুতেই বাইরে থাকলে প্রথম কয়েকটা ঘর ছাড় (যাতে আটকে না যায়)
  clear(a, b) {
    let i = Math.floor(a.x / CELL);
    let j = Math.floor(a.y / CELL);
    const di = Math.sign(b.x - a.x);
    const dj = Math.sign(b.y - a.y);
    // রেখার কত ভাগ পার হলে পরের খাড়া বা আড়াআড়ি দাগে পৌঁছায়
    const stepX = di ? CELL / Math.abs(b.x - a.x) : Infinity;
    const stepY = dj ? CELL / Math.abs(b.y - a.y) : Infinity;
    let nextX = di ? ((i + (di > 0 ? 1 : 0)) * CELL - a.x) / (b.x - a.x) : Infinity;
    let nextY = dj ? ((j + (dj > 0 ? 1 : 0)) * CELL - a.y) / (b.y - a.y) : Infinity;
    let inside = false;
    for (let n = 0; ; n++) {
      if (this.walkable((i + 0.5) * CELL, (j + 0.5) * CELL)) inside = true;
      else if (inside || n > 6) return false;
      if (Math.min(nextX, nextY) > 1) return true;
      if (nextX < nextY) { i += di; nextX += stepX; } else { j += dj; nextY += stepY; }
    }
  }

  // goal-এ যেতে এখন কোন দিকে হাঁটবে। null মানে সোজা goal-এর দিকে
  next(from, goal, id) {
    if (this.clear(from, goal)) return null;
    const angle = id * 2.4;
    const r = SPREAD * ((id % 5) / 4);
    const ox = Math.cos(angle) * r;
    const oy = Math.sin(angle) * r;
    const nodes = this.nodes.map((n) => ({ x: n.x + ox, y: n.y + oy }));
    const ends = nodes.map((n, i) => i).filter((i) => this.clear(goal, nodes[i]));
    let best = null;
    let score = Infinity;
    let left = Infinity;
    nodes.forEach((n, i) => {
      let rest = Infinity;
      for (const j of ends) rest = Math.min(rest, this.far[i][j] + dist(nodes[j], goal));
      const total = dist(from, n) + rest;
      // সমান হলে যে মোড় লক্ষ্যের বেশি কাছে
      if (total > score + 0.5 || (total > score - 0.5 && rest >= left)) return;
      if (dist(from, n) < 1 || !this.clear(from, n)) return;
      best = n;
      score = total;
      left = rest;
    });
    return best;
  }
}

const cache = new WeakMap(); // প্রতিটা map-এর হিসাব একবারই
function pathsFor(map) {
  if (!cache.has(map)) cache.set(map, new Paths(map));
  return cache.get(map);
}

module.exports = { pathsFor };
