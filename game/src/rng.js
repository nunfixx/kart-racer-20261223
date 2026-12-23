// Seeded pseudo-random generator (mulberry32). Every race, item roll and
// screenshot staging runs off one of these so a seed always replays the
// same race, frame for frame.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(lo, hi) {
      return lo + (hi - lo) * this.next();
    },
    int(lo, hi) {
      return lo + Math.floor(this.next() * (hi - lo + 1));
    },
    pick(list) {
      return list[Math.floor(this.next() * list.length) % list.length];
    },
  };
}
