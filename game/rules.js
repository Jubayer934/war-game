// গেমের সংখ্যা (game-plan.md অনুযায়ী)
module.exports = {
  START_GOLD: 200,
  START_MINERS: 2,
  MINER_COST: 200,     // room বানানোর সময় বদলানো যায়
  COSTS: [200, 250, 300, 350, 400, 450, 500],  // room বানানোর সময় এর একটা
  MINER_MAX: 8,
  MINER_LIFE: 40,
  MINER_INCOME: 10,    // room বানানোর সময় বদলানো যায়
  INCOMES: [10, 15, 20, 25, 30, 35, 40, 45, 50],

  BATTALIONS: 3,
  BATTALION_SLOTS: 20,
  // ক্রম: সৈনিক, তীরন্দাজ, অশ্বারোহী, যুদ্ধহাতি
  UNITS: [
    { cost: 50, size: 1, life: 100, speed: 40, range: 20, hit: 10, every: 10, beats: 2 },
    { cost: 50, size: 1, life: 50, speed: 40, range: 180, hit: 12, every: 15, beats: 3 },
    { cost: 100, size: 2, life: 260, speed: 70, range: 25, hit: 18, every: 10, beats: 1 },
    { cost: 200, size: 4, life: 800, speed: 28, range: 30, hit: 30, every: 20, beats: 0, statue: 2 },
  ],

  BONUS: 1.5,
  STATUE_LIFE: 5000,
  STATUE_HIT: 40,      // প্রতি সেকেন্ডে একবার
  STATUE_SIZE: 30,     // মূর্তির গা: এতটা দূর থেকেও আঘাত লাগে
  SIGHT: 200,          // আক্রমণে থাকা সৈন্য এতদূরের শত্রুকে ধরে
  TOUCH: 30,           // পাহারার সৈন্য গায়ের কাছের শত্রুকে সবসময় মারে
  DANGER: 150,         // মজুরের "আশেপাশে"
  SAFE_TICKS: 50,      // ৫ সেকেন্ড
  MATCH_TICKS: 6000,   // ১০ মিনিট
  ATTACK: 0,
  GUARD: 1,
  RETREAT: 2,

  TICK_MS: 100,     // server-এর হিসাব: প্রতি সেকেন্ডে ১০ বার
  SEND_EVERY: 2,    // data পাঠানো: প্রতি ২ tick-এ একবার

  // মজুরের এক চক্র = ৫ সেকেন্ড (tick-এ): যাওয়া, খোঁড়া, ফেরা
  GO_TICKS: 15,
  DIG_TICKS: 20,
  BACK_TICKS: 15,
};
