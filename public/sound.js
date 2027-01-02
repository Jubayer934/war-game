// খেলার শব্দ। কোনো sound file নেই, browser-এ নিজেই বানানো হয়
const Sound = (() => {
  let ctx = null;
  let muted = false;
  try { muted = localStorage.getItem('war-mute') === '1'; } catch { /* storage বন্ধ থাকলে চালু থাকবে */ }
  const last = {};

  // [শুরুর সুর, শেষের সুর, কত সেকেন্ড, ঢেউয়ের ধরন, জোর, কত পরে]
  const NOTES = {
    coin: [[880, 880, 0.07, 'square', 0.04], [1320, 1320, 0.1, 'square', 0.04, 0.07]],
    buy: [[330, 520, 0.12, 'triangle', 0.12]],
    order: [[220, 220, 0.09, 'sawtooth', 0.07], [330, 330, 0.16, 'sawtooth', 0.07, 0.09]],
    hit: [[190, 90, 0.06, 'square', 0.035]],
    arrow: [[1400, 500, 0.09, 'triangle', 0.04]],
    fall: [[150, 45, 0.22, 'sine', 0.14]],
    alarm: [[620, 620, 0.16, 'square', 0.07], [460, 460, 0.2, 'square', 0.07, 0.18]],
    win: [[523, 523, 0.15, 'triangle', 0.15], [659, 659, 0.15, 'triangle', 0.15, 0.15], [784, 784, 0.35, 'triangle', 0.15, 0.3]],
    lose: [[392, 392, 0.2, 'triangle', 0.15], [330, 330, 0.2, 'triangle', 0.15, 0.2], [262, 200, 0.45, 'triangle', 0.15, 0.4]],
  };
  // একই শব্দ এর চেয়ে ঘন ঘন বাজে না (মিলিসেকেন্ড)
  const GAP = { hit: 180, fall: 250, arrow: 300, coin: 400, alarm: 8000 };

  return {
    get muted() { return muted; },
    // browser প্রথম ছোঁয়ার আগে শব্দ চালু করতে দেয় না
    unlock() {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      ctx ??= new Audio();
      if (ctx.state !== 'running') ctx.resume();
    },
    toggle() {
      muted = !muted;
      try { localStorage.setItem('war-mute', muted ? '1' : '0'); } catch { /* ঠিক আছে */ }
    },
    play(name) {
      if (muted || !ctx || ctx.state !== 'running' || document.hidden) return;
      const now = performance.now();
      if (now - (last[name] ?? -1e9) < (GAP[name] ?? 60)) return;
      last[name] = now;
      for (const [from, to, long, type, loud, wait = 0] of NOTES[name]) {
        const at = ctx.currentTime + wait;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(from, at);
        osc.frequency.exponentialRampToValueAtTime(to, at + long);
        gain.gain.setValueAtTime(loud, at);
        gain.gain.exponentialRampToValueAtTime(0.001, at + long);
        osc.connect(gain).connect(ctx.destination);
        osc.start(at);
        osc.stop(at + long);
      }
    },
  };
})();
