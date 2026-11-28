// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play,
// paused and game over (caught or escaped).
//
// ?seed=N fixes the run's random pattern. ?shot=start|play|end (with &seed=N)
// stages that scene instead of running the loop, paints it and sets
// window.__shotReady for a screenshot. ?selftest=1 plays 40 seconds with the
// autopilot and writes the result into the page for a headless check.
import { BEST_KEY, LIVES, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CORN, EVENT_HIT, EVENT_LAND, EVENT_LUNGE, EVENT_OVER, EVENT_PIE, EVENT_WIN } from './world.js';
import { ACTION_CONFIRM, ACTION_DUCK, ACTION_JUMP, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, computeGrade } from './render.js';
import { autopilot, stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const selftest = params.get('selftest');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, world.goals(), performance.now() / 1000, world.runLog());
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runSelftest() {
  // Play with the screenshot autopilot and report the outcome in the DOM.
  // ?duration=<seconds> stretches the run (default 40); 120 s covers a win.
  const duration = Math.min(180, Math.max(5, Number(params.get('duration') || 40)));
  let events = 0;
  for (let index = 0; index < duration / STEP; index += 1) {
    events |= world.step(STEP, autopilot(world.state, 0.9), false);
    if (world.state.over) break;
  }
  const state = world.state;
  const report = [
    `SELFTEST distance=${Math.floor(state.distance)} score=${Math.floor(state.score)}`,
    `lives=${state.lives} corn=${state.cornCollected} pie=${state.pieCollected}`,
    `over=${state.over} won=${state.won} events=${events}`,
    `grade=${computeGrade(state, world.goals().filter((g) => g.done).length).letter} closeCalls=${state.closeCalls} log=${state.logCount} chase=${state.chaseCount}`,
    `entities=${state.entities.filter((e) => e.active).length}`,
  ].join(' | ');
  const div = document.createElement('div');
  div.id = 'selftest';
  div.textContent = report;
  document.body.appendChild(div);
  // Also render one frame so a screenshot shows the 3D scene.
  renderer.draw(state, state.over ? SCREEN_OVER : SCREEN_PLAY, 0, world.goals(), performance.now() / 1000, world.runLog());
  window.__shotReady = true;
  console.log(report);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    audio.click();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. ${LIVES} lives. Run to Freedom Forest, 1000 metres.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    world.state.newBest = world.state.score > best;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    if (world.state.won) {
      audio.win();
      announce(`Escaped! Score ${Math.floor(world.state.score)}. Best ${Math.floor(best)}.`);
    } else {
      audio.caught();
      announce(`Caught. Score ${Math.floor(world.state.score)}. Best ${Math.floor(best)}.`);
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    return actions;
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { direction: 0, jump: false, duck: false }, true);
      return;
    }
    const move = {
      direction: input.direction(),
      jump: Boolean(actions & ACTION_JUMP),
      duck: Boolean(actions & ACTION_DUCK) || input.duckHeld(),
    };
    if (move.jump) audio.jump();
    const events = world.step(STEP, move, false);
    if (events & EVENT_HIT) {
      audio.hit();
      renderer.shake(0.9);
      announce(world.state.lives === 1 ? 'Hit. 1 life left.' : `Hit. ${world.state.lives} lives left.`);
    }
    if (events & EVENT_CORN) audio.corn();
    if (events & EVENT_PIE) audio.pie();
    if (events & EVENT_LUNGE) audio.lunge();
    if (events & EVENT_LAND) audio.land();
    if (events & EVENT_WIN) endGame();
    else if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(actions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    audio.setWind(screen === SCREEN_PLAY ? world.state.speed / 23 : 0);
    renderer.draw(world.state, screen, best, world.goals(), now / 1000, world.runLog());
  }

  // Wire the on-screen buttons.
  const wire = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', (event) => {
      event.stopPropagation();
      audio.unlock();
      fn();
    });
  };
  wire('btn-start', startGame);
  wire('btn-resume', () => { screen = SCREEN_PLAY; announce('Playing.'); });
  wire('btn-restart', startGame);
  wire('btn-restart-pause', startGame);
  wire('btn-menu', () => { world.reset(); screen = SCREEN_TITLE; announce('Title screen. Press Space or click to start.'); });
  wire('btn-left', () => input.queueLane(-1));
  wire('btn-right', () => input.queueLane(1));
  wire('btn-jump', () => input.queueJump());
  wire('btn-duck', () => input.queueDuck());

  // Leaving the tab pauses a running game rather than letting the farmer catch the turkey unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Turkey Escape 3D. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else if (selftest) runSelftest();
else runGame();
