// The screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh world, steered by a simple autopilot (look ahead in
// each lane, keep clear of hazards, jump the low knives, duck the high ones,
// chase the nearest corn when that is safe), so the frame is what a short game
// really looks like and the same seed always gives the same frame. The play
// scene is then dressed with the game's own placement and particle calls so one
// frame shows the turkey, the farmer close behind, an oven and a knife, a
// pickup, particles and the HUD all at once.
import { LANES, STEP } from './config.js';
import { EVENT_OVER, EVENT_WIN, KIND_CORN, KIND_KNIFE_HIGH, KIND_KNIFE_LOW, KIND_OVEN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 26;
const END_LIMIT_SECONDS = 180;
const HORIZON_PLAY = 0.9;
const HORIZON_END = 0.3;
const SAMPLE = 1 / 30;

/** Seconds until the turkey, running in `lane`, meets a hazard it cannot clear. */
function timeToHit(state, lane, horizon) {
  const turkeyZ = -state.distance;
  for (let t = SAMPLE; t <= horizon; t += SAMPLE) {
    const z = turkeyZ - state.speed * t;
    for (const entity of state.entities) {
      if (!entity.active) continue;
      const dz = entity.z - z;
      if (Math.abs(dz) > 1.4) continue;
      if (Math.abs(LANES[entity.lane] - LANES[lane]) > 1.1) continue;
      if (entity.kind === KIND_OVEN) return t;
      if (entity.kind === KIND_KNIFE_LOW && state.y < 0.9) return t;
      if (entity.kind === KIND_KNIFE_HIGH && !state.ducking) return t;
    }
  }
  return Infinity;
}

/** The autopilot's move for one step: a lane change, a jump and a duck flag. */
export function autopilot(state, horizon) {
  let bestLane = state.lane;
  let bestTime = timeToHit(state, state.lane, horizon);
  for (let lane = 0; lane < 3; lane += 1) {
    if (lane === state.lane) continue;
    const time = timeToHit(state, lane, horizon);
    if (time > bestTime) {
      bestTime = time;
      bestLane = lane;
    }
  }
  // Steer toward the nearest corn in the chosen lane when it is safe.
  let corn = null;
  for (const entity of state.entities) {
    if (!entity.active || entity.kind !== KIND_CORN) continue;
    if (entity.lane !== bestLane) continue;
    if (corn === null || entity.z < corn.z) corn = entity;
  }
  if (corn && bestTime === Infinity) bestLane = corn.lane;
  const direction = bestLane > state.lane ? 1 : bestLane < state.lane ? -1 : 0;
  // Jump the low knife / duck the high one when it is a few metres ahead.
  let jump = false;
  let duck = false;
  const turkeyZ = -state.distance;
  for (const entity of state.entities) {
    if (!entity.active) continue;
    const ahead = turkeyZ - entity.z;
    if (ahead < 3 || ahead > 11) continue;
    if (Math.abs(LANES[entity.lane] - LANES[bestLane]) > 1.1) continue;
    if (entity.kind === KIND_KNIFE_LOW && state.y === 0) jump = true;
    if (entity.kind === KIND_KNIFE_HIGH) duck = true;
  }
  return { direction, jump, duck };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start)
 * and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  const state = world.state;
  world.reset();
  if (name !== 'play' && name !== 'end' && name !== 'win') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { direction: 0, jump: false, duck: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  const horizon = name === 'end' ? HORIZON_END : HORIZON_PLAY;
  if (name === 'win') {
    // A full winning run with the strong autopilot: the ESCAPED end screen.
    for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
      const move = autopilot(state, HORIZON_PLAY);
      const events = world.step(STEP, move, false);
      if (events & EVENT_WIN) break;
      if (state.over) break;
    }
    return { screen: SCREEN_OVER, best: Math.floor(state.score) };
  }
  for (let index = 0; index < limit / STEP; index += 1) {
    const move = autopilot(state, horizon);
    if (world.step(STEP, move, false) & EVENT_OVER) break;
  }
  if (name === 'play') {
    // Dress the frame with the game's own calls: an oven and a knife ahead, a
    // corn in the turkey's lane, the farmer close behind, a gold burst.
    const sideLane = state.lane === 0 ? 2 : 0;
    world.placeEntity(KIND_OVEN, sideLane, 14);
    world.placeEntity(KIND_KNIFE_LOW, 1, 10);
    world.placeEntity(KIND_CORN, state.lane, 6);
    state.farmerGap = 5.2;
    state.combo = Math.max(state.combo, 3);
    state.comboTimer = 2.5;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    world.burst(LANES[state.lane], 1.1, -state.distance - 6, 0xf2c94c, 20, 2.6);
    world.burst(state.x, 0.2, -state.distance, 0xc9a86a, 8, 1.4);
    state.callout = 'CLOSE CALL! x3';
    state.calloutUntil = state.elapsed + 30;
    state.speaker = 'FARMER';
    state.message = "Oven's hot, bird. Hold still.";
    return { screen: SCREEN_PLAY, best: Math.floor(state.score) };
  }
  // End: make sure the turkey is caught, even if the short-horizon pilot survived.
  if (!state.over) {
    state.farmerGap = 2.4;
    world.step(STEP, { direction: 0, jump: false, duck: false }, false);
  }
  return { screen: SCREEN_OVER, best: Math.floor(state.score) };
}
