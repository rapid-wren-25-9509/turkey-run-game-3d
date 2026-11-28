// A small seeded random number generator (mulberry32): the same seed gives the
// same run, which is what makes the screenshot scenes repeatable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick one of `choices` with the seeded random. */
export function pick(random, choices) {
  return choices[Math.floor(random() * choices.length)];
}

/** An integer from 0 to `max - 1` with the seeded random. */
export function intBelow(random, max) {
  return Math.floor(random() * max);
}
