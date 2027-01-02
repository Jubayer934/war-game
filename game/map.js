// মাঠের মাপ আর জায়গা। সব হিসাব server-এ থাকে।
// সব map একই মাপের। কাত করে দেখার পরে (x ০.৭৫) screen-এ ১৬:৯ হয়
const WIDTH = 1866;
const HEIGHT = 1400;
const CX = WIDTH / 2;
const CY = HEIGHT / 2;
const MINE_DIST = 150;   // মূর্তি থেকে খনি (মাঠের মাঝের দিকে)
const ROAD_HALF = 40;    // রাস্তার অর্ধেক চওড়া

// (x, y) থেকে a-b রেখার দূরত্ব
function toSegment(x, y, [ax, ay, bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - dx * k, y - ay - dy * k);
}

// বন, পাথর আর ঘাস: রাস্তা, পানি আর ঘাঁটি বাদ দিয়ে। প্রতিবার একই জায়গায় বসে
function scatter(bases, roads, moat, taken, middle) {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const list = [];
  const free = (x, y, fromRoad, fromBase) => roads.every((r) => toSegment(x, y, r) > fromRoad)
    && Math.hypot(x - CX, y - middle) > moat + 60
    && bases.every((b) => Math.hypot(x - b.statue.x, y - b.statue.y) > fromBase
      && Math.hypot(x - b.mine.x, y - b.mine.y) > 100)
    && taken.every(([, tx, ty]) => Math.hypot(x - tx, y - ty) > 80);
  for (let gy = 70; gy < HEIGHT; gy += 85) {
    for (let gx = 50; gx < WIDTH; gx += 80) {
      const x = Math.round(gx + (rand() - 0.5) * 36);
      const y = Math.round(gy + (rand() - 0.5) * 36);
      const pick = rand();
      if (pick < 0.7 && free(x, y, 90, 290)) list.push([pick < 0.4 ? 'tree_1' : 'tree_2', x, y]);
      else if (pick > 0.94 && free(x, y, 65, 250)) list.push([pick > 0.97 ? 'rock_1' : 'rock_2', x, y]);
      else if (pick > 0.82 && free(x, y, 55, 180)) list.push(['grass', x, y]);
    }
  }
  return list;
}

// spots: ঘাঁটিগুলোর জায়গা, center: ঘাঁটিগুলোর মাঝখান
function makeMap(spots, center, roads, plaza, moat, bridges) {
  const middle = center[1]; // চত্বরের মাঝখান
  const bases = spots.map(([x, y], id) => {
    const dx = center[0] - x;
    const dy = center[1] - y;
    const len = Math.hypot(dx, dy);
    return {
      id,
      statue: { x, y },
      mine: {
        x: Math.round(x + (dx / len) * MINE_DIST),
        y: Math.round(y + (dy / len) * MINE_DIST),
      },
    };
  });

  // তাঁবু, পতাকা আর বেড়া: ঘাঁটির বাইরের দিকে
  const camp = [];
  for (const { id, statue: { x, y } } of bases) {
    const sx = Math.sign(x - CX);
    const sy = Math.sign(y - CY) || 1;
    const spotsAt = sx
      ? [[sx * 235, -sy * 30], [sx * 60, sy * 250], [sx * 215, sy * 175]]
      : [[-250, sy * 60], [250, sy * 60], [150, sy * 210]];
    camp.push(['tent', x + spotsAt[0][0], y + spotsAt[0][1], id]);
    camp.push(['tent', x + spotsAt[1][0], y + spotsAt[1][1], id]);
    camp.push(['flag', x + spotsAt[2][0], y + spotsAt[2][1], id]);
  }
  // রাস্তার ধারে বেড়া (প্রথম চারটা বাদে বাকিগুলো মাঝের রাস্তা)
  for (const [ax, ay, bx, by] of roads.slice(0, spots.length === 3 ? 3 : 4)) {
    const len = Math.hypot(bx - ax, by - ay);
    const nx = -(by - ay) / len;
    const ny = (bx - ax) / len;
    const inward = (CX - ax) * nx + (CY - ay) * ny > 0 ? 1 : -1;
    for (const k of [0.33, 0.67]) {
      camp.push(['fence',
        Math.round(ax + (bx - ax) * k + nx * inward * 62),
        Math.round(ay + (by - ay) * k + ny * inward * 62)]);
    }
  }

  return {
    players: spots.length,
    width: WIDTH,
    height: HEIGHT,
    statueRange: 340,
    guardRange: 250,
    bases,
    roads,
    roadWidth: ROAD_HALF * 2,
    plaza: { x: CX, y: middle, r: plaza, moat, bridges },
    decor: [...camp, ...scatter(bases, roads, moat, camp, middle)],
  };
}

const loop = (pts) => pts.map((p, i) => [...p, ...pts[(i + 1) % pts.length]]);
const CROSS = [[40, CY, WIDTH - 40, CY], [CX, 40, CX, HEIGHT - 40]];

// চার কোণ বর্গাকারে: পাশাপাশি দুই ঘাঁটি সবসময় ৮০০, তাই কেউ বাড়তি সুবিধা পায় না
const L = CX - 400;
const Rt = CX + 400;
const T = CY - 400;
const B = CY + 400;
const corners = [[L, T], [Rt, T], [Rt, B], [L, B]];
// কোণাকুণি রাস্তা: চত্বর থেকে চার ঘাঁটি, সামনের শত্রুর কাছে সোজা যাওয়ার পথ
const DIAGONALS = corners.map(([x, y]) => [CX, CY, x, y]);
const SQUARE = [...loop(corners), ...CROSS, ...DIAGONALS];
const EIGHT = [0, 45, 90, 135, 180, 225, 270, 315]; // সেতু
const map4 = makeMap(corners, [CX, CY], SQUARE, 130, 200, EIGHT);

// ২ জন: কোণাকুণি দুই ঘাঁটি, রাস্তা আর সাজ ৪ জনের মতো
const map2 = makeMap([corners[0], corners[2]], [CX, CY], SQUARE, 130, 200, EIGHT);

// ৩ জন: সমবাহু ত্রিভুজ, প্রতি বাহু ৮০০
const TALL = Math.round((800 * Math.sqrt(3)) / 2);
const topY = Math.round(CY - TALL / 2);
const tri = [
  [CX, topY],                 // উপরে মাঝে
  [CX + 400, topY + TALL],    // নিচে ডান
  [CX - 400, topY + TALL],    // নিচে বাম
];
const triCenter = topY + Math.round((TALL * 2) / 3);
// মাঝ থেকে তিন বাহুর দিকে তিনটা রাস্তা
const spokes = [90, 210, 330].map((deg) => {
  const a = (deg * Math.PI) / 180;
  return [CX, triCenter, Math.round(CX + Math.cos(a) * 231), Math.round(triCenter + Math.sin(a) * 231)];
});
const map3 = makeMap(tri, [CX, triCenter], [...loop(tri), ...spokes], 90, 145, [90, 210, 330]);

module.exports = { maps: { 2: map2, 3: map3, 4: map4 } };
