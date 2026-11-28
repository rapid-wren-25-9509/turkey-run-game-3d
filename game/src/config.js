// Turkey Escape 3D — every tuning number and colour in one place.
// The turkey runs toward -Z down a farm track; distance is metres from the start.
// Three lanes, jump to clear low knives, duck under high ones, change lanes for ovens.

export const LANES = [-2.4, 0, 2.4];
export const WIN_DISTANCE = 1000;
export const STEP = 1 / 60;
export const LIVES = 3;

export const SPEED = {
  base: 10, // m/s at the start line
  max: 23, // m/s near Freedom Forest
  rampPerMetre: 0.013, // extra m/s gained per metre run
};

export const PLAYER = {
  laneCooldown: 0.18, // seconds between lane changes
  jumpVelocity: 8.4, // m/s upward when jumping
  gravity: 24, // m/s^2 pulling the turkey back down
  duckTime: 0.55, // seconds a duck lasts
  invulnerable: 1.6, // seconds of flashing safety after a hit
  jumpClearHeight: 0.9, // a low knife is cleared above this height
};

export const FARMER = {
  startGap: 14, // metres behind the turkey at the start
  maxGap: 16, // the farmer never falls further back than this
  recoverPerSecond: 0.45, // gap regained while running clean
  hitPenalty: 4.5, // metres the farmer gains on every hit
  catchGap: 2.5, // at or below this gap the farmer catches the turkey
  lungeGap: 6, // below this gap the farmer visibly lunges
};

export const SPAWN = {
  aheadMin: 85, // nearest a new row may appear, in metres ahead
  aheadMax: 125, // farthest a new row may appear
  rowInterval: 0.95, // seconds between hazard rows at the start
  rowIntervalMin: 0.55, // seconds between rows at full speed
  pieChance: 0.16, // chance a pickup row is a pie instead of corn
};

export const POINTS = {
  perMetre: 1, // score per metre run
  corn: 10,
  pie: 50,
  dodge: 2, // bonus for passing a hazard untouched
};

export const STAGES = [
  { name: 'FARMYARD', from: 0, to: 300, sky: 0x8fc0e8, fog: 0xa8c8e0, ground: 0x6f9e4a, track: 0x9a7b4f },
  { name: 'BARNYARD', from: 300, to: 650, sky: 0xf2b879, fog: 0xe8a86a, ground: 0x7d9b4a, track: 0x8a6f42 },
  { name: 'KITCHEN RUN', from: 650, to: 1000, sky: 0xd96a4a, fog: 0xc96a4a, ground: 0x8a7a4a, track: 0x7a5238 },
  { name: 'FREEDOM FOREST', from: 1000, to: Infinity, sky: 0x7fae6a, fog: 0x8fb573, ground: 0x4a7d3a, track: 0x6b5238 },
];

/** The farmer's name (the same farmer as the 2D entry) and the cool-streak ladder. */
export const FARMER_NAME = 'FARMER BARNABY';
export const STREAK_LEVELS = [
  { at: 0, label: 'COOL' },
  { at: 3, label: 'CHILLED' },
  { at: 5, label: 'ICE COLD' },
  { at: 8, label: 'COLD TURKEY!' },
];

/** The goals checklist the HUD shows; each is checked off as the run earns it. */
export const GOALS = [
  { id: 'reach', label: 'Reach Freedom Forest (1000 m)', target: 1000 },
  { id: 'corn', label: 'Collect 10 corn cobs', target: 10 },
  { id: 'pie', label: 'Collect 3 pumpkin pies', target: 3 },
  { id: 'oven', label: 'Dodge 5 ovens', target: 5 },
  { id: 'knife', label: 'Dodge 5 carving knives', target: 5 },
  { id: 'lives', label: 'Finish with all 3 lives', target: 3 },
];

export const PALETTE = {
  panel: 'rgba(24, 18, 10, 0.78)',
  panelBorder: '#d98a2b',
  panelBorderDim: '#8a6a3a',
  text: '#f5e6c8',
  muted: '#c9a86a',
  amber: '#f2a93b',
  orange: '#e8762b',
  red: '#e5534b',
  green: '#7fb069',
  cream: '#fff3d6',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'turkey-escape-3d.best';
