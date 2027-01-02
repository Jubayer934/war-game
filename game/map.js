// মাঠের মাপ আর জায়গা। সব হিসাব server-এ থাকে।
const EDGE = 300;        // কিনারা থেকে ঘাঁটি
const MINE_DIST = 150;   // মূর্তি থেকে খনি (মাঠের মাঝের দিকে)

// spots: ঘাঁটিগুলোর জায়গা, center: ঘাঁটিগুলোর মাঝখান
function makeMap(width, height, spots, center, decor) {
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
  return {
    players: spots.length,
    width,
    height,
    statueRange: 340,
    guardRange: 250,
    bases,
    decor: decor.map(([t, x, y]) => [t, x + EDGE - 200, y + EDGE - 200]),
  };
}

// ২ জন: কোণাকুণি, দূরত্ব ১০০০ (প্রতি দিকে ৭০৭)
const D = Math.round(1000 / Math.SQRT2);
const size2 = D + EDGE * 2;
const map2 = makeMap(
  size2, size2,
  [[EDGE, EDGE], [EDGE + D, EDGE + D]],
  [size2 / 2, size2 / 2],
  [
    ['tree_1', 930, 130], ['tree_2', 1020, 210], ['tree_1', 830, 90],
    ['tree_2', 130, 930], ['tree_1', 210, 1030], ['tree_2', 90, 820],
    ['rock_1', 553, 553], ['rock_2', 620, 485], ['rock_2', 485, 625],
    ['grass', 520, 220], ['grass', 220, 520], ['grass', 890, 580],
    ['grass', 580, 890], ['grass', 760, 340], ['grass', 340, 760],
  ],
);

// ৩ জন: সমবাহু ত্রিভুজ, প্রতি বাহু ৮০০
const SIDE = 800;
const TALL = Math.round((SIDE * Math.sqrt(3)) / 2);
const width3 = SIDE + EDGE * 2;
const height3 = TALL + EDGE * 2;
const map3 = makeMap(
  width3, height3,
  [
    [width3 / 2, EDGE],           // উপরে মাঝে
    [EDGE + SIDE, EDGE + TALL],   // নিচে ডান
    [EDGE, EDGE + TALL],          // নিচে বাম
  ],
  [width3 / 2, EDGE + Math.round((TALL * 2) / 3)],
  [
    ['tree_1', 130, 170], ['tree_2', 220, 100], ['tree_2', 90, 320],
    ['tree_2', 1070, 170], ['tree_1', 980, 100], ['tree_1', 1110, 320],
    ['tree_1', 520, 1040], ['tree_2', 690, 1030],
    ['rock_1', 600, 660], ['rock_2', 545, 690], ['rock_2', 650, 625],
    ['grass', 400, 540], ['grass', 800, 540], ['grass', 600, 890],
    ['grass', 600, 450], ['grass', 220, 620], ['grass', 980, 620],
  ],
);

// ৪ জন: চার কোণে, পাশাপাশি দূরত্ব ৮০০
const size4 = 800 + EDGE * 2;
const far = size4 - EDGE;
const map4 = makeMap(
  size4, size4,
  [[EDGE, EDGE], [far, EDGE], [far, far], [EDGE, far]],
  [size4 / 2, size4 / 2],
  [
    ['tree_1', 520, 70], ['tree_2', 680, 100], ['tree_1', 60, 520],
    ['tree_2', 95, 690], ['tree_1', 1140, 500], ['tree_2', 1110, 670],
    ['tree_1', 500, 1150], ['tree_2', 690, 1135],
    ['rock_1', 600, 590], ['rock_2', 555, 640], ['rock_2', 650, 545],
    ['grass', 420, 400], ['grass', 780, 420], ['grass', 400, 790],
    ['grass', 800, 780], ['grass', 600, 260], ['grass', 600, 940],
    ['grass', 280, 600], ['grass', 930, 600],
  ],
);

module.exports = { maps: { 2: map2, 3: map3, 4: map4 } };
