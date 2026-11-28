// The game's rules and state, with no drawing and no browser in it: the turkey
// running down three lanes, the farmer chasing from behind, ovens and carving
// knives to dodge, corn and pie to collect, stages, score, lives and goals.
// step() advances one fixed step and returns what happened as bit flags, so the
// caller can react (sounds, callouts) without the world knowing about screens.
// Nothing here allocates after createWorld returns, except the entity pool.
import { FARMER, LANES, LIVES, PLAYER, POINTS, SPAWN, SPEED, STAGES, WIN_DISTANCE } from './config.js';
import { intBelow, pick } from './random.js';

export const KIND_OVEN = 0;
export const KIND_KNIFE_LOW = 1;
export const KIND_KNIFE_HIGH = 2;
export const KIND_CORN = 3;
export const KIND_PIE = 4;

export const EVENT_HIT = 1;
export const EVENT_CORN = 2;
export const EVENT_PIE = 4;
export const EVENT_OVER = 8;
export const EVENT_WIN = 16;
export const EVENT_DODGE = 32;
export const EVENT_LUNGE = 64;
export const EVENT_LAND = 128;

const POOL_SIZE = 96;
const PARTICLE_CAP = 320;
const LOG_CAP = 8; // the run log keeps the last 8 recorded events
const CHASE_CAP = 240; // chase samples: one per 0.5 s covers a 120 s run

function isHazard(kind) {
  return kind === KIND_OVEN || kind === KIND_KNIFE_LOW || kind === KIND_KNIFE_HIGH;
}

export function createWorld(random) {
  const entities = [];
  for (let index = 0; index < POOL_SIZE; index += 1) {
    entities.push({ active: false, id: 0, kind: KIND_OVEN, lane: 1, z: 0, passed: false, spin: random() * Math.PI * 2 });
  }
  const particles = [];
  for (let index = 0; index < PARTICLE_CAP; index += 1) {
    particles.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, color: 0xffffff, size: 0.2 });
  }
  // Pre-allocated run-log slots, so recording never allocates mid-run.
  const logSlots = [];
  for (let index = 0; index < LOG_CAP; index += 1) {
    logSlots.push({ t: 0, dist: 0, text: '' });
  }
  const state = {
    entities,
    particles,
    distance: 0,
    speed: SPEED.base,
    score: 0,
    combo: 0,
    comboTimer: 0,
    lives: LIVES,
    lane: 1,
    x: 0,
    y: 0,
    vy: 0,
    ducking: false,
    duckTimer: 0,
    invulnerable: 0,
    laneCooldown: 0,
    farmerGap: FARMER.startGap,
    lungeWarned: false,
    stageIndex: 0,
    elapsed: 0,
    rowTimer: 1.2,
    nextId: 1,
    cornCollected: 0,
    pieCollected: 0,
    ovenDodged: 0,
    knifeDodged: 0,
    over: false,
    won: false,
    callout: null,
    calloutUntil: 0,
    message: 'Run, turkey, run!',
    messageTimer: 0,
    speaker: 'TIP', // who the dialogue bar speaks for: TIP (a hint) or FARMER (a quip)
    bestCombo: 0, // the run's highest combo, for the tricks panel
    closeCalls: 0, // farmer lunges survived: the run's narrow escapes
    newBest: false, // set by the caller when this run beats the stored best
    logCount: 0, // run-log entries recorded, into the logSlots ring
    logSlots, // pre-allocated run-log slots { t, dist, text }
    chaseCount: 0, // chase samples recorded, one per 0.5 s of a real run
    chaseNext: 0.5, // elapsed time of the next chase sample
    chaseDist: new Float32Array(CHASE_CAP), // turkey distance per chase sample
    chaseGap: new Float32Array(CHASE_CAP), // farmer gap per chase sample
    dustTimer: 0, // counts down to the next dust puff behind the turkey
  };

  function turkeyZ() {
    return -state.distance;
  }

  function stageFor(distance) {
    for (let i = STAGES.length - 1; i >= 0; i -= 1) {
      if (distance >= STAGES[i].from) return i;
    }
    return 0;
  }

  function reset() {
    for (const entity of entities) entity.active = false;
    for (const particle of particles) particle.active = false;
    state.distance = 0;
    state.speed = SPEED.base;
    state.score = 0;
    state.combo = 0;
    state.comboTimer = 0;
    state.lives = LIVES;
    state.lane = 1;
    state.x = 0;
    state.y = 0;
    state.vy = 0;
    state.ducking = false;
    state.duckTimer = 0;
    state.invulnerable = 0;
    state.laneCooldown = 0;
    state.farmerGap = FARMER.startGap;
    state.lungeWarned = false;
    state.stageIndex = 0;
    state.elapsed = 0;
    state.rowTimer = 1.2;
    state.cornCollected = 0;
    state.pieCollected = 0;
    state.ovenDodged = 0;
    state.knifeDodged = 0;
    state.over = false;
    state.won = false;
    state.callout = null;
    state.calloutUntil = 0;
    state.message = 'Run, turkey, run!';
    state.messageTimer = 0;
    state.speaker = 'TIP';
    state.bestCombo = 0;
    state.closeCalls = 0;
    state.newBest = false;
    state.logCount = 0;
    state.chaseCount = 0;
    state.chaseNext = 0.5;
    state.dustTimer = 0;
  }

  function freeEntity() {
    for (let index = 0; index < entities.length; index += 1) {
      if (!entities[index].active) return entities[index];
    }
    return null;
  }

  function freeParticle() {
    for (let index = 0; index < particles.length; index += 1) {
      if (!particles[index].active) return particles[index];
    }
    return null;
  }

  /** A burst of particles at a point, for pickups, hits and landings. */
  function burst(x, y, z, color, count, power) {
    for (let n = 0; n < count; n += 1) {
      const p = freeParticle();
      if (!p) return;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      const angle = random() * Math.PI * 2;
      const up = random() * power;
      p.vx = Math.cos(angle) * power * (0.4 + random() * 0.6);
      p.vy = up;
      p.vz = Math.sin(angle) * power * (0.4 + random() * 0.6) + state.speed * 0.3;
      p.maxLife = 0.5 + random() * 0.5;
      p.life = p.maxLife;
      p.color = color;
      p.size = 0.12 + random() * 0.22;
    }
  }

  function spawnEntity(kind, lane, ahead) {
    const entity = freeEntity();
    if (!entity) return null;
    entity.active = true;
    entity.id = state.nextId;
    state.nextId += 1;
    entity.kind = kind;
    entity.lane = lane;
    entity.z = turkeyZ() - ahead;
    entity.passed = false;
    entity.spin = random() * Math.PI * 2;
    return entity;
  }

  /** Place one entity a set distance ahead of the turkey (used by screenshot staging). */
  function placeEntity(kind, lane, ahead) {
    return spawnEntity(kind, lane, ahead);
  }

  function hazardKind() {
    const roll = random();
    if (roll < 0.5) return KIND_OVEN;
    if (roll < 0.8) return KIND_KNIFE_LOW;
    return KIND_KNIFE_HIGH;
  }

  function shuffledLanes() {
    const lanes = [0, 1, 2];
    for (let i = lanes.length - 1; i > 0; i -= 1) {
      const j = intBelow(random, i + 1);
      const tmp = lanes[i];
      lanes[i] = lanes[j];
      lanes[j] = tmp;
    }
    return lanes;
  }

  function spawnRow() {
    const ahead = SPAWN.aheadMin + random() * (SPAWN.aheadMax - SPAWN.aheadMin);
    const roll = random();
    const lanes = shuffledLanes();
    if (roll < 0.34) {
      // One hazard, one lane.
      spawnEntity(hazardKind(), lanes[0], ahead);
    } else if (roll < 0.58) {
      // Two hazards, always one lane left open.
      spawnEntity(hazardKind(), lanes[0], ahead);
      spawnEntity(hazardKind(), lanes[1], ahead + 1.5);
    } else if (roll < 0.78) {
      // A line of corn to chase, sometimes with a hazard beside it.
      for (let i = 0; i < 3; i += 1) spawnEntity(KIND_CORN, lanes[0], ahead + i * 5);
      if (random() < 0.4) spawnEntity(hazardKind(), lanes[1], ahead + 5);
    } else if (roll < 0.78 + SPAWN.pieChance) {
      // A pie, worth a life, guarded by a hazard.
      spawnEntity(KIND_PIE, lanes[0], ahead);
      spawnEntity(hazardKind(), lanes[1], ahead + 2);
    } else {
      // One hazard and a corn in another lane: a choice, not a wall.
      spawnEntity(hazardKind(), lanes[0], ahead);
      spawnEntity(KIND_CORN, lanes[1], ahead + 3);
    }
  }

  function rowInterval() {
    const t = Math.min(1, state.distance / WIN_DISTANCE);
    return SPAWN.rowInterval + (SPAWN.rowIntervalMin - SPAWN.rowInterval) * t;
  }

  function showCallout(text) {
    state.callout = text;
    state.calloutUntil = state.elapsed + 1.4;
  }

  /** Record one run-log entry in the ring (the last LOG_CAP events). No gameplay effect. */
  function logEvent(text) {
    const slot = state.logSlots[state.logCount % LOG_CAP];
    slot.t = state.elapsed;
    slot.dist = Math.floor(state.distance);
    slot.text = text;
    state.logCount += 1;
  }

  /** Grow the combo streak (capped so the HUD never reads like a bug). */
  function bumpCombo() {
    state.combo = Math.min(9, state.combo + 1);
    state.comboTimer = 2.5;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
  }

  /** The farmer's lines for the dialogue bar, picked at random. */
  const FARMER_QUIPS = [
    "Oven's hot, bird. Hold still.",
    'Come back here, dinner!',
    'My carving knife is getting impatient!',
    'Thanksgiving is coming, turkey!',
    'You can run, but you cannot hide from the oven!',
  ];
  function farmerQuip() {
    // Cosmetic only: Math.random, so picking a line never touches the gameplay
    // random stream (which would change the hazard pattern).
    return FARMER_QUIPS[intBelow(Math.random, FARMER_QUIPS.length)];
  }

  /** Dust puffs behind the turkey: cosmetic, so they use Math.random too. */
  function dust(x, y, z) {
    for (let n = 0; n < 2; n += 1) {
      const p = freeParticle();
      if (!p) return;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      const angle = Math.random() * Math.PI * 2;
      const up = Math.random() * 0.8;
      p.vx = Math.cos(angle) * 0.8 * (0.4 + Math.random() * 0.6);
      p.vy = up;
      p.vz = Math.sin(angle) * 0.8 * (0.4 + Math.random() * 0.6) + state.speed * 0.3;
      p.maxLife = 0.5 + Math.random() * 0.5;
      p.life = p.maxLife;
      p.color = 0xc9a86a;
      p.size = 0.12 + Math.random() * 0.22;
    }
  }

  /** A fresh contextual tip for the message bar, from the situation right now. */
  function situationalMessage() {
    if (state.farmerGap < 6) return 'The farmer is lunging — run!';
    const z = turkeyZ();
    let nearest = null;
    for (const entity of entities) {
      if (!entity.active || !isHazard(entity.kind)) continue;
      const ahead = z - entity.z;
      if (ahead < 0 || ahead > 25) continue;
      if (nearest === null || entity.z > nearest.z) nearest = entity;
    }
    if (nearest) {
      if (Math.abs(LANES[nearest.lane] - state.x) > 1.1) return 'Hazard ahead — hold your lane!';
      if (nearest.kind === KIND_OVEN) return 'Oven ahead! Steer around it!';
      if (nearest.kind === KIND_KNIFE_LOW) return 'Low knife ahead! Jump it!';
      return 'High knife ahead! Duck under it!';
    }
    if (state.combo >= 5) return 'Clean streak! Keep it going!';
    if (state.farmerGap > 12) return 'Clean running — the farmer is falling back.';
    return 'Run, turkey, run!';
  }

  function hit(kind) {
    state.lives -= 1;
    logEvent(kind === KIND_OVEN
      ? 'Lost a life to a glowing oven'
      : kind === KIND_KNIFE_LOW
        ? 'Lost a life to a low carving knife'
        : 'Lost a life to a high carving knife');
    state.combo = 0;
    state.comboTimer = 0;
    state.invulnerable = PLAYER.invulnerable;
    state.farmerGap = Math.max(1, state.farmerGap - FARMER.hitPenalty);
    burst(state.x, 1.0, turkeyZ(), 0xe5534b, 26, 3.2);
    burst(state.x, 0.6, turkeyZ(), 0xf2a93b, 14, 2.4);
    showCallout(state.lives > 0 ? 'HIT! THE FARMER CLOSES IN!' : 'CAUGHT!');
    state.speaker = 'FARMER';
    state.messageTimer = 2.5; // let the quip stay up a full beat
    state.message = state.lives > 0 ? farmerQuip() : 'The farmer caught the turkey.';
    if (state.lives <= 0) {
      state.over = true;
      state.won = false;
    }
  }

  /**
   * One fixed step. `input` is { direction: -1|0|1, jump: bool, duck: bool }.
   * With `harmless` set (the title screen's backdrop) things spawn and pass but
   * nothing touches the turkey and nothing scores.
   */
  function step(dt, input, harmless) {
    let events = 0;
    if (state.over) {
      updateParticles(dt);
      return 0;
    }
    state.elapsed += dt;
    state.speed = Math.min(SPEED.max, SPEED.base + state.distance * SPEED.rampPerMetre);
    state.distance += state.speed * dt;
    if (!harmless) state.score += state.speed * dt * POINTS.perMetre;
    const prevStage = state.stageIndex;
    state.stageIndex = stageFor(state.distance);
    // Record the run's story: stage arrivals (the forest arrival is the win line, logged below).
    if (!harmless && state.stageIndex !== prevStage && state.stageIndex < STAGES.length - 1) {
      logEvent(`Reached ${STAGES[state.stageIndex].name}`);
    }
    // Chase samples for the end screen's graph: one per half second of a real run.
    if (!harmless && state.chaseCount < CHASE_CAP) {
      while (state.elapsed >= state.chaseNext && state.chaseCount < CHASE_CAP) {
        state.chaseDist[state.chaseCount] = state.distance;
        state.chaseGap[state.chaseCount] = state.farmerGap;
        state.chaseCount += 1;
        state.chaseNext += 0.5;
      }
    }

    // Lane steering with a short cooldown so one press moves one lane.
    state.laneCooldown = Math.max(0, state.laneCooldown - dt);
    if (input.direction !== 0 && state.laneCooldown <= 0) {
      const next = Math.min(2, Math.max(0, state.lane + input.direction));
      if (next !== state.lane) {
        state.lane = next;
        state.laneCooldown = PLAYER.laneCooldown;
      }
    }
    const targetX = LANES[state.lane];
    state.x += (targetX - state.x) * Math.min(1, dt * 14);

    // Jump physics; landing kicks up dust.
    if (input.jump && state.y === 0 && !state.ducking) {
      state.vy = PLAYER.jumpVelocity;
      events |= 0; // the caller plays the whoosh from the jump flag
    }
    if (state.y > 0 || state.vy !== 0) {
      state.y += state.vy * dt;
      state.vy -= PLAYER.gravity * dt;
      if (state.y <= 0) {
        state.y = 0;
        state.vy = 0;
        burst(state.x, 0.1, turkeyZ(), 0xc9a86a, 8, 1.2);
        events |= EVENT_LAND;
      }
    }

    // Ducking lasts a short while.
    if (input.duck) state.duckTimer = PLAYER.duckTime;
    state.duckTimer = Math.max(0, state.duckTimer - dt);
    state.ducking = state.duckTimer > 0;

    if (state.invulnerable > 0) state.invulnerable = Math.max(0, state.invulnerable - dt);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 0;
    }

    // The farmer: recovers while the run is clean, lunges when close, catches at the line.
    if (!harmless) {
      state.farmerGap = Math.min(FARMER.maxGap, state.farmerGap + FARMER.recoverPerSecond * dt);
      if (state.farmerGap < FARMER.lungeGap && !state.lungeWarned) {
        state.lungeWarned = true;
        state.closeCalls += 1;
        logEvent('Close call! The farmer lunged');
        showCallout('FARMER LUNGE!');
        state.speaker = 'FARMER';
        state.messageTimer = 2.5;
        state.message = farmerQuip();
        events |= EVENT_LUNGE;
      }
      if (state.farmerGap > FARMER.lungeGap + 2) state.lungeWarned = false;
      if (state.farmerGap <= FARMER.catchGap) {
        state.over = true;
        state.won = false;
        logEvent('Caught by the farmer');
        state.message = 'The farmer caught the turkey.';
        return EVENT_OVER;
      }
    }

    // Spawning.
    state.rowTimer -= dt;
    if (state.rowTimer <= 0) {
      spawnRow();
      state.rowTimer = rowInterval();
    }

    // Entities: pass, collide, collect.
    const z = turkeyZ();
    for (let index = 0; index < entities.length; index += 1) {
      const entity = entities[index];
      if (!entity.active) continue;
      if (entity.z > z + 12) {
        entity.active = false;
        if (!harmless && isHazard(entity.kind) && !entity.passed) {
          state.score += POINTS.dodge;
          bumpCombo();
          if (entity.kind === KIND_OVEN) state.ovenDodged += 1;
          else state.knifeDodged += 1;
          events |= EVENT_DODGE;
        }
        continue;
      }
      if (harmless) continue;
      const dz = entity.z - z;
      if (Math.abs(dz) > 1.3) continue;
      if (Math.abs(LANES[entity.lane] - state.x) > 1.1) continue;
      if (entity.kind === KIND_CORN) {
        entity.active = false;
        const mult = 1 + Math.min(state.combo, 10) * 0.1;
        state.score += Math.round(POINTS.corn * mult);
        bumpCombo();
        state.cornCollected += 1;
        burst(LANES[entity.lane], 1.0, entity.z, 0xf2c94c, 18, 2.6);
        if (state.combo >= 5) showCallout(`CORN RUSH! x${state.combo}`);
        events |= EVENT_CORN;
      } else if (entity.kind === KIND_PIE) {
        entity.active = false;
        state.score += POINTS.pie;
        bumpCombo();
        state.pieCollected += 1;
        if (state.lives < LIVES) {
          state.lives += 1;
          logEvent('Pumpkin pie! +1 life');
        }
        burst(LANES[entity.lane], 1.0, entity.z, 0xe8762b, 22, 3.0);
        showCallout('PIE! +1 LIFE');
        events |= EVENT_PIE;
      } else if (state.invulnerable === 0) {
        entity.passed = true;
        const clears = entity.kind === KIND_KNIFE_LOW
          ? state.y >= PLAYER.jumpClearHeight
          : entity.kind === KIND_KNIFE_HIGH
            ? state.ducking
            : false;
        if (!clears) {
          entity.active = false;
          hit(entity.kind);
          events |= EVENT_HIT;
          if (state.over) {
            events |= EVENT_OVER;
            break;
          }
        }
      }
    }

    // Winning: Freedom Forest at 1000 m.
    if (!harmless && state.distance >= WIN_DISTANCE) {
      state.over = true;
      state.won = true;
      logEvent('Escaped into Freedom Forest!');
      showCallout('ESCAPED!');
      state.message = 'The turkey reached Freedom Forest!';
      events |= EVENT_WIN;
    }

    if (state.callout && state.elapsed > state.calloutUntil) state.callout = null;
    // A dust trail behind the turkey while it runs on the ground.
    if (!harmless && !state.over && state.y === 0) {
      state.dustTimer -= dt;
      if (state.dustTimer <= 0) {
        state.dustTimer = 0.12;
        dust(state.x, 0.15, turkeyZ() + 0.6);
      }
    }
    // Refresh the message bar from the situation every couple of seconds.
    state.messageTimer -= dt;
    if (state.messageTimer <= 0) {
      state.messageTimer = 2.5;
      state.message = situationalMessage();
      state.speaker = 'TIP';
    }
    updateParticles(dt);
    return events;
  }

  function updateParticles(dt) {
    for (let index = 0; index < particles.length; index += 1) {
      const p = particles[index];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 9 * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy = 0;
      }
    }
  }

  /** Goals progress for the HUD checklist: { id, done, progress, target }. */
  function goals() {
    return [
      { id: 'reach', done: state.distance >= WIN_DISTANCE, progress: Math.min(WIN_DISTANCE, Math.floor(state.distance)), target: WIN_DISTANCE },
      { id: 'corn', done: state.cornCollected >= 10, progress: state.cornCollected, target: 10 },
      { id: 'pie', done: state.pieCollected >= 3, progress: state.pieCollected, target: 3 },
      { id: 'oven', done: state.ovenDodged >= 5, progress: state.ovenDodged, target: 5 },
      { id: 'knife', done: state.knifeDodged >= 5, progress: state.knifeDodged, target: 5 },
      { id: 'lives', done: state.over && state.won && state.lives === LIVES, progress: state.lives, target: 3 },
    ];
  }

  /** The run log in chronological order: the last LOG_CAP recorded events. Called only for the end screen. */
  function runLog() {
    const kept = Math.min(LOG_CAP, state.logCount);
    const start = state.logCount > LOG_CAP ? state.logCount % LOG_CAP : 0;
    const out = [];
    for (let i = 0; i < kept; i += 1) out.push(state.logSlots[(start + i) % LOG_CAP]);
    return out;
  }

  reset();
  return { state, reset, step, burst, placeEntity, goals, runLog, turkeyZ };
}
