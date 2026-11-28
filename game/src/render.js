// The 3D renderer: builds the farm track, the turkey, the farmer, the hazards
// and pickups from Three.js primitives, moves the camera behind the turkey, and
// keeps the dense-but-tidy DOM HUD in step with the world state. Nothing here
// knows the rules; it only paints what the world says is there.
import * as THREE from 'three';
import { FARMER, GOALS, LANES, STAGES, STREAK_LEVELS, WIN_DISTANCE } from './config.js';
import { KIND_CORN, KIND_KNIFE_HIGH, KIND_KNIFE_LOW, KIND_OVEN, KIND_PIE } from './world.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;

const RECYCLE_SPAN = 220; // metres of environment that recycle ahead of the turkey

function lambert(color, extra = {}) {
  return new THREE.MeshLambertMaterial({ color, ...extra });
}

function box(w, h, d, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = false;
  return mesh;
}

function sphere(r, material, sx = 1, sy = 1, sz = 1) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), material);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}

function cone(r, h, material) {
  return new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), material);
}

function cylinder(rt, rb, h, material, segments = 10) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments), material);
}

/** A grass-and-dirt ground texture drawn once on a canvas: no image files.
 *  Autumn gold grass with fallen-leaf speckles (orange, red, gold). */
function groundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#a8873f';
  ctx.fillRect(0, 0, 256, 256);
  // Autumn grass speckles and fallen leaves.
  for (let i = 0; i < 900; i += 1) {
    ctx.fillStyle = ['#8a6a2a', '#b8862f', '#c96a2a', '#a83a1e', '#d9a03a'][i % 5];
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // The dirt track down the middle (the lanes live here).
  ctx.fillStyle = '#a8875a';
  ctx.fillRect(88, 0, 80, 256);
  ctx.fillStyle = '#96784e';
  ctx.fillRect(96, 0, 64, 256);
  for (let i = 0; i < 260; i += 1) {
    ctx.fillStyle = ['#86684a', '#b08f66', '#77593e'][i % 3];
    ctx.fillRect(92 + Math.random() * 72, Math.random() * 256, 3, 2);
  }
  // Lane dashes.
  ctx.fillStyle = '#e8d9a8';
  for (let y = 0; y < 256; y += 64) {
    ctx.fillRect(126, y, 4, 28);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 220);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The turkey, the star of the show: big, fanned tail toward the camera (the
 *  third-person camera sits behind it), red wattle and snood, brown and gold
 *  body, and a "TURKEY" name tag floating above it so one glance says turkey. */
function buildTurkey() {
  const brown = lambert(0x8a5a2e);
  const darkBrown = lambert(0x5f3a1c);
  const gold = lambert(0xd98a2b);
  const cream = lambert(0xf2e3c2);
  const orange = lambert(0xe8762b);
  const red = lambert(0xd93a2b);
  const black = lambert(0x1a1a1a);
  const featherColors = [lambert(0xb85c28), lambert(0xe07b28), lambert(0xf2b544), lambert(0xc0392b)];
  const tipColors = [lambert(0x6b2a12), lambert(0x8a4a1a), lambert(0xb8641e), lambert(0x7a1e16)];

  const group = new THREE.Group();
  const body = sphere(0.72, brown, 1, 0.88, 1.15);
  body.position.y = 0.98;
  group.add(body);
  const breast = sphere(0.5, cream, 0.9, 0.8, 0.7);
  breast.position.set(0, 0.9, -0.5);
  group.add(breast);
  const head = sphere(0.38, lambert(0xc0392b), 1, 1, 1);
  head.position.set(0, 1.66, -0.66);
  group.add(head);
  const beak = cone(0.14, 0.44, gold);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, 1.62, -1.08);
  group.add(beak);
  // The snood: the red flap dangling over the beak.
  const snood = sphere(0.1, red, 0.8, 1.8, 0.8);
  snood.position.set(0, 1.44, -0.98);
  group.add(snood);
  const wattle = sphere(0.13, red, 1, 1.5, 1);
  wattle.position.set(0, 1.42, -0.94);
  group.add(wattle);
  const eyeL = sphere(0.06, black);
  eyeL.position.set(-0.18, 1.76, -0.92);
  group.add(eyeL);
  const eyeR = sphere(0.06, black);
  eyeR.position.set(0.18, 1.76, -0.92);
  group.add(eyeR);
  // Tail feathers fanned wide at the back, toward the camera: seven feathers
  // in autumn colours with dark tips, spread in a semicircle.
  const tail = new THREE.Group();
  for (let i = -3; i <= 3; i += 1) {
    const angle = i * 0.32;
    const feather = sphere(0.2, featherColors[(i + 3) % 4], 1, 2.3, 0.42);
    feather.position.set(Math.sin(angle) * 0.95, 1.15 + Math.cos(angle) * 0.8, 0.78);
    feather.rotation.z = -angle;
    feather.rotation.x = -0.38 - Math.abs(i) * 0.05;
    tail.add(feather);
    const tip = sphere(0.12, tipColors[(i + 3) % 4], 1, 1.6, 0.4);
    tip.position.set(Math.sin(angle) * 1.25, 1.3 + Math.cos(angle) * 1.05, 0.86);
    tip.rotation.z = -angle;
    tip.rotation.x = -0.38 - Math.abs(i) * 0.05;
    tail.add(tip);
  }
  tail.position.y = 0.35;
  group.add(tail);
  // Wings with gold tips.
  const wingL = sphere(0.38, darkBrown, 0.35, 0.85, 1.15);
  wingL.position.set(-0.66, 1.02, -0.05);
  group.add(wingL);
  const wingR = sphere(0.38, darkBrown, 0.35, 0.85, 1.15);
  wingR.position.set(0.66, 1.02, -0.05);
  group.add(wingR);
  const wingTipL = sphere(0.16, gold, 0.4, 0.9, 1.0);
  wingTipL.position.set(-0.72, 0.78, 0.28);
  group.add(wingTipL);
  const wingTipR = sphere(0.16, gold, 0.4, 0.9, 1.0);
  wingTipR.position.set(0.72, 0.78, 0.28);
  group.add(wingTipR);
  // Legs.
  const legL = cylinder(0.06, 0.06, 0.6, orange, 6);
  legL.position.set(-0.26, 0.3, 0);
  group.add(legL);
  const legR = cylinder(0.06, 0.06, 0.6, orange, 6);
  legR.position.set(0.26, 0.3, 0);
  group.add(legR);
  // Name tag: a small canvas sprite above the bird, always facing the camera.
  const tagCanvas = document.createElement('canvas');
  tagCanvas.width = 256;
  tagCanvas.height = 64;
  const tagCtx = tagCanvas.getContext('2d');
  tagCtx.fillStyle = 'rgba(24, 18, 10, 0.85)';
  tagCtx.beginPath();
  tagCtx.roundRect(6, 6, 244, 52, 12);
  tagCtx.fill();
  tagCtx.strokeStyle = '#d98a2b';
  tagCtx.lineWidth = 4;
  tagCtx.stroke();
  tagCtx.fillStyle = '#fff3d6';
  tagCtx.font = 'bold 34px system-ui, sans-serif';
  tagCtx.textAlign = 'center';
  tagCtx.textBaseline = 'middle';
  tagCtx.fillText('🦃 TURKEY', 128, 34);
  const tagTexture = new THREE.CanvasTexture(tagCanvas);
  tagTexture.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTexture, transparent: true, depthWrite: false }));
  tag.scale.set(2.0, 0.5, 1);
  tag.position.set(0, 2.65, 0);
  group.add(tag);
  group.userData = { wingL, wingR, legL, legR, body, tail };
  return group;
}

/** The farmer as the Thanksgiving cook: tall white chef's hat, white chef's
 *  coat, apron (straps over the shoulders, so it reads from behind — the
 *  camera sits behind him as he chases), red neckerchief, and a carving knife
 *  in his right hand. He is coming for dinner, and the turkey knows it. */
function buildFarmer() {
  const skin = lambert(0xe8b88a);
  const white = lambert(0xf5f0e6);
  const chefWhite = lambert(0xffffff);
  const pants = lambert(0x2e4a7a);
  const dark = lambert(0x3a2a1a);
  const red = lambert(0xc0392b);
  const steel = new THREE.MeshLambertMaterial({ color: 0xd8dde6, emissive: 0x223344, emissiveIntensity: 0.4 });
  const group = new THREE.Group();
  const legL = box(0.22, 0.7, 0.22, pants);
  legL.position.set(-0.16, 0.35, 0);
  group.add(legL);
  const legR = box(0.22, 0.7, 0.22, pants);
  legR.position.set(0.16, 0.35, 0);
  group.add(legR);
  // White chef's coat.
  const body = box(0.66, 0.66, 0.4, chefWhite);
  body.position.y = 1.0;
  group.add(body);
  // Apron on the front, with a drumstick emblem pinned on it.
  const apron = box(0.5, 0.55, 0.06, white);
  apron.position.set(0, 0.94, -0.22);
  group.add(apron);
  const drumMeat = sphere(0.09, lambert(0x8a5a2b), 1, 0.9, 1);
  drumMeat.position.set(0, 0.98, -0.27);
  group.add(drumMeat);
  const drumBone = cylinder(0.03, 0.03, 0.16, white, 6);
  drumBone.rotation.x = Math.PI / 2;
  drumBone.position.set(0, 1.1, -0.27);
  group.add(drumBone);
  // Apron straps over the shoulders (visible from behind).
  const strapL = box(0.1, 0.2, 0.44, white);
  strapL.position.set(-0.18, 1.36, 0);
  group.add(strapL);
  const strapR = box(0.1, 0.2, 0.44, white);
  strapR.position.set(0.18, 1.36, 0);
  group.add(strapR);
  // Red neckerchief at the back of the neck.
  const kerchief = box(0.3, 0.14, 0.06, red);
  kerchief.position.set(0, 1.38, 0.2);
  group.add(kerchief);
  const armL = box(0.16, 0.6, 0.16, chefWhite);
  armL.position.set(-0.44, 1.0, 0);
  group.add(armL);
  const armR = box(0.16, 0.6, 0.16, chefWhite);
  armR.position.set(0.44, 1.0, 0);
  group.add(armR);
  // Carving knife in his right hand, blade pointing down at his side.
  const knife = new THREE.Group();
  const knifeBlade = box(0.05, 0.5, 0.16, steel);
  knifeBlade.position.y = -0.3;
  knife.add(knifeBlade);
  const knifeTip = cone(0.08, 0.18, steel);
  knifeTip.rotation.x = Math.PI;
  knifeTip.position.y = -0.62;
  knife.add(knifeTip);
  const knifeGrip = box(0.07, 0.18, 0.09, dark);
  knifeGrip.position.y = 0.02;
  knife.add(knifeGrip);
  knife.position.set(0, -0.32, -0.05);
  armR.add(knife);
  const head = sphere(0.26, skin);
  head.position.y = 1.55;
  group.add(head);
  const nose = sphere(0.06, skin);
  nose.position.set(0, 1.52, -0.26);
  group.add(nose);
  // Tall chef's hat: band plus a puffy top.
  const hatBand = cylinder(0.24, 0.26, 0.22, chefWhite, 12);
  hatBand.position.y = 1.82;
  group.add(hatBand);
  const hatPuffL = sphere(0.16, chefWhite, 1, 0.9, 1);
  hatPuffL.position.set(-0.14, 2.0, 0);
  group.add(hatPuffL);
  const hatPuffR = sphere(0.16, chefWhite, 1, 0.9, 1);
  hatPuffR.position.set(0.14, 2.0, 0);
  group.add(hatPuffR);
  const hatPuffC = sphere(0.18, chefWhite, 1, 0.9, 1);
  hatPuffC.position.set(0, 2.06, 0);
  group.add(hatPuffC);
  const bootL = box(0.24, 0.14, 0.4, dark);
  bootL.position.set(-0.16, 0.07, -0.05);
  group.add(bootL);
  const bootR = box(0.24, 0.14, 0.4, dark);
  bootR.position.set(0.16, 0.07, -0.05);
  group.add(bootR);
  group.userData = { legL, legR, armL, armR };
  return group;
}

function buildOven() {
  const metal = lambert(0x3a3a42);
  const darkMetal = lambert(0x23232a);
  const glow = new THREE.MeshLambertMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 1.6 });
  const group = new THREE.Group();
  const body = box(1.9, 2.1, 1.2, metal);
  body.position.y = 1.05;
  group.add(body);
  const doorFrame = box(1.6, 1.3, 0.04, darkMetal);
  doorFrame.position.set(0, 0.95, 0.6);
  group.add(doorFrame);
  const door = box(1.4, 1.1, 0.08, glow);
  door.position.set(0, 0.95, 0.62);
  group.add(door);
  const top = box(2.0, 0.18, 1.3, darkMetal);
  top.position.y = 2.18;
  group.add(top);
  const chimney = box(0.3, 0.7, 0.3, darkMetal);
  chimney.position.set(0.6, 2.6, -0.2);
  group.add(chimney);
  const knob = cylinder(0.09, 0.09, 0.1, darkMetal, 8);
  knob.rotation.x = Math.PI / 2;
  knob.position.set(-0.6, 1.75, 0.62);
  group.add(knob);
  const knob2 = knob.clone();
  knob2.position.x = 0.6;
  group.add(knob2);
  group.userData = { door };
  return group;
}

function buildKnife() {
  const steel = new THREE.MeshLambertMaterial({ color: 0xd8dde6, emissive: 0x223344, emissiveIntensity: 0.4 });
  const handle = lambert(0x7a4a26);
  const group = new THREE.Group();
  const blade = box(0.28, 0.06, 1.9, steel);
  group.add(blade);
  const tip = cone(0.14, 0.5, steel);
  tip.rotation.x = -Math.PI / 2;
  tip.position.z = -1.15;
  group.add(tip);
  const grip = box(0.3, 0.12, 0.55, handle);
  grip.position.z = 1.1;
  group.add(grip);
  return group;
}

function buildCorn() {
  const yellow = lambert(0xf2c94c);
  const green = lambert(0x4a7d3a);
  const group = new THREE.Group();
  const cob = cylinder(0.22, 0.22, 0.85, yellow, 10);
  group.add(cob);
  const tip = sphere(0.22, yellow, 1, 0.7, 1);
  tip.position.y = 0.45;
  group.add(tip);
  const huskL = cone(0.16, 0.6, green);
  huskL.position.set(-0.22, -0.35, 0);
  huskL.rotation.z = 0.5;
  group.add(huskL);
  const huskR = cone(0.16, 0.6, green);
  huskR.position.set(0.22, -0.35, 0);
  huskR.rotation.z = -0.5;
  group.add(huskR);
  return group;
}

function buildPie() {
  const crust = lambert(0x8a5a2b);
  const filling = lambert(0xc0392b);
  const cream = lambert(0xfff3d6);
  const group = new THREE.Group();
  const base = cylinder(0.42, 0.36, 0.22, crust, 12);
  group.add(base);
  const top = cylinder(0.36, 0.36, 0.08, filling, 12);
  top.position.y = 0.14;
  group.add(top);
  const dollop = sphere(0.12, cream, 1, 0.7, 1);
  dollop.position.y = 0.24;
  group.add(dollop);
  return group;
}

/** An autumn tree: orange, red, gold or olive foliage (the Freedom Forest wall
 *  passes its own green). Colours are picked with Math.random at build time,
 *  so they never touch the gameplay random stream. */
const AUTUMN_LEAVES = [0xd2691e, 0xb8321e, 0xe8a020, 0x7a8a2a];
function buildTree(leafColor) {
  const trunk = lambert(0x6b4a2a);
  const leaves = lambert(leafColor ?? AUTUMN_LEAVES[Math.floor(Math.random() * AUTUMN_LEAVES.length)]);
  const group = new THREE.Group();
  const trunkMesh = cylinder(0.18, 0.26, 1.6, trunk, 8);
  trunkMesh.position.y = 0.8;
  group.add(trunkMesh);
  const c1 = cone(1.5, 2.6, leaves);
  c1.position.y = 2.6;
  group.add(c1);
  const c2 = cone(1.1, 2.0, leaves);
  c2.position.y = 4.0;
  group.add(c2);
  return group;
}

/** A cornucopia (horn of plenty): a golden horn with pumpkins, apples and corn
 *  spilling out — Thanksgiving set dressing by the track. */
function buildCornucopia() {
  const horn = lambert(0xd98a2b);
  const pumpkin = lambert(0xe8762b);
  const apple = lambert(0xc0392b);
  const corn = lambert(0xf2c94c);
  const group = new THREE.Group();
  const coneMesh = cone(0.55, 1.6, horn);
  coneMesh.rotation.z = Math.PI / 2.3;
  coneMesh.position.set(0.2, 0.45, 0);
  group.add(coneMesh);
  const fruit = [
    [0.5, 0.3, 0.3, pumpkin, 0.22],
    [0.75, 0.25, -0.2, apple, 0.18],
    [0.95, 0.22, 0.25, corn, 0.16],
    [1.15, 0.2, -0.05, pumpkin, 0.2],
    [0.6, 0.3, -0.35, apple, 0.16],
  ];
  for (const [x, y, z, mat, r] of fruit) {
    const piece = sphere(r, mat);
    piece.position.set(x, y, z);
    group.add(piece);
  }
  return group;
}

/** A roast turkey on a platter beside the Freedom Forest sign: the dinner the
 *  turkey just escaped, waiting at the finish line. */
function buildRoastPlatter() {
  const group = new THREE.Group();
  const platter = cylinder(0.9, 0.7, 0.12, lambert(0xf5f0e6), 16);
  platter.position.y = 0.85;
  group.add(platter);
  const table = box(2.2, 0.08, 1.4, lambert(0x6b4a2a));
  table.position.y = 0.75;
  group.add(table);
  for (const x of [-1.0, 1.0]) {
    for (const z of [-0.6, 0.6]) {
      const leg = box(0.1, 0.75, 0.1, lambert(0x5a3a28));
      leg.position.set(x, 0.38, z);
      group.add(leg);
    }
  }
  const roast = sphere(0.55, lambert(0x8a5a2e), 1, 0.75, 1.2);
  roast.position.y = 1.15;
  group.add(roast);
  for (const s of [-1, 1]) {
    const drum = cylinder(0.06, 0.06, 0.4, lambert(0xe8dcc0), 6);
    drum.rotation.z = s * 0.9;
    drum.position.set(s * 0.45, 1.2, -0.5);
    group.add(drum);
    const meat = sphere(0.12, lambert(0x8a5a2e));
    meat.position.set(s * 0.62, 1.32, -0.5);
    group.add(meat);
  }
  return group;
}

function buildFenceSegment() {
  const wood = lambert(0x8a6b46);
  const group = new THREE.Group();
  for (let i = 0; i < 3; i += 1) {
    const post = box(0.18, 1.3, 0.18, wood);
    post.position.set(0, 0.65, -4 + i * 4);
    group.add(post);
  }
  for (const y of [0.5, 1.0]) {
    const rail = box(0.1, 0.12, 8.4, wood);
    rail.position.set(0, y, 0);
    group.add(rail);
  }
  return group;
}

function buildBarn() {
  const red = lambert(0x9e2b25);
  const roof = lambert(0x5a3a28);
  const group = new THREE.Group();
  const body = box(9, 5, 7, red);
  body.position.y = 2.5;
  group.add(body);
  const roofMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 3.6, 3.2, 4, 1), roof);
  roofMesh.rotation.y = Math.PI / 4;
  roofMesh.scale.set(1.35, 1, 1.05);
  roofMesh.position.y = 6.4;
  group.add(roofMesh);
  const door = box(2.4, 3.2, 0.1, lambert(0x5a3a28));
  door.position.set(0, 1.6, 3.55);
  group.add(door);
  return group;
}

function buildCloud() {
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  const group = new THREE.Group();
  for (let i = 0; i < 4; i += 1) {
    const puff = sphere(1.6 + Math.random() * 1.4, white, 1.4, 0.7, 1);
    puff.position.set((i - 1.5) * 2.2, Math.random() * 0.8, Math.random() * 1.5);
    group.add(puff);
  }
  return group;
}

/** A scarecrow by the track: post, crossbar, straw hat, pumpkin head. */
function buildScarecrow() {
  const wood = lambert(0x6b4a2a);
  const straw = lambert(0xe8c95a);
  const shirt = lambert(0x3a6b9e);
  const group = new THREE.Group();
  const post = box(0.14, 2.2, 0.14, wood);
  post.position.y = 1.1;
  group.add(post);
  const bar = box(1.4, 0.12, 0.12, wood);
  bar.position.y = 1.7;
  group.add(bar);
  const body = box(0.7, 0.9, 0.2, shirt);
  body.position.y = 1.35;
  group.add(body);
  const head = sphere(0.32, lambert(0xe8762b), 1, 0.9, 1);
  head.position.y = 2.15;
  group.add(head);
  const hatTop = cone(0.34, 0.4, straw);
  hatTop.position.y = 2.5;
  group.add(hatTop);
  const hatBrim = cylinder(0.5, 0.5, 0.04, straw, 10);
  hatBrim.position.y = 2.32;
  group.add(hatBrim);
  return group;
}

/** A windmill on the horizon: stone tower and four blades that turn. */
function buildWindmill() {
  const stone = lambert(0x9a8a7a);
  const roof = lambert(0x5a3a28);
  const wood = lambert(0x6b4a2a);
  const group = new THREE.Group();
  const tower = cylinder(2.2, 3.0, 11, stone, 10);
  tower.position.y = 5.5;
  group.add(tower);
  const cap = cone(2.6, 2.6, roof);
  cap.position.y = 12.2;
  group.add(cap);
  const hub = sphere(0.4, wood);
  hub.position.set(0, 9.6, 2.6);
  group.add(hub);
  const blades = new THREE.Group();
  for (let i = 0; i < 4; i += 1) {
    const blade = box(0.7, 4.6, 0.08, wood);
    blade.position.y = 2.3;
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    arm.add(blade);
    blades.add(arm);
  }
  blades.position.set(0, 9.6, 2.7);
  group.add(blades);
  group.userData = { blades };
  return group;
}

/** The particle shader: one THREE.Points, per-particle size, colour and alpha. */
const PARTICLE_VERTEX = `
  attribute float psize;
  attribute vec3 pcolor;
  attribute float palpha;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = pcolor;
    vAlpha = palpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = psize * (280.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const PARTICLE_FRAGMENT = `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    if (dot(uv, uv) > 0.25) discard;
    gl_FragColor = vec4(vColor, vAlpha);
  }
`;

const PARTICLE_CAP = 320;

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(STAGES[0].sky);
  scene.fog = new THREE.Fog(STAGES[0].fog, 45, 170);
  const camera = new THREE.PerspectiveCamera(66, 1, 0.1, 400);
  const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x6b7a4a, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d0, 1.2);
  sun.position.set(25, 55, 35);
  scene.add(sun);
  scene.add(sun.target);

  // Ground: one long static plane, grass with a dirt track down the middle.
  const groundMat = new THREE.MeshLambertMaterial({ map: groundTexture() });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(70, 2300), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, -1050);
  scene.add(ground);

  // Environment pools that recycle ahead of the turkey as it runs.
  const fences = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 22; i += 1) {
      const segment = buildFenceSegment();
      segment.position.set(side * 4.6, 0, 12 - i * 10);
      scene.add(segment);
      fences.push(segment);
    }
  }
  const trees = [];
  for (let i = 0; i < 38; i += 1) {
    const tree = buildTree();
    const side = i % 2 === 0 ? -1 : 1;
    tree.position.set(side * (8 + Math.random() * 22), 0, -Math.random() * RECYCLE_SPAN);
    tree.scale.setScalar(0.8 + Math.random() * 0.9);
    scene.add(tree);
    trees.push(tree);
  }
  const hayBales = [];
  for (let i = 0; i < 16; i += 1) {
    const bale = cylinder(0.7, 0.7, 1.1, lambert(0xd8b25a), 10);
    bale.rotation.z = Math.PI / 2;
    const side = i % 2 === 0 ? -1 : 1;
    bale.position.set(side * (5.6 + Math.random() * 3), 0.7, -Math.random() * RECYCLE_SPAN);
    scene.add(bale);
    hayBales.push(bale);
  }
  const pumpkins = [];
  for (let i = 0; i < 20; i += 1) {
    const pumpkin = sphere(0.45, lambert(0xe8762b), 1, 0.85, 1);
    const side = i % 2 === 0 ? -1 : 1;
    pumpkin.position.set(side * (5.2 + Math.random() * 6), 0.38, -Math.random() * RECYCLE_SPAN);
    scene.add(pumpkin);
    pumpkins.push(pumpkin);
  }
  const clouds = [];
  for (let i = 0; i < 12; i += 1) {
    const cloud = buildCloud();
    cloud.scale.setScalar(1.6);
    cloud.position.set((Math.random() - 0.5) * 120, 20 + Math.random() * 10, -Math.random() * 300);
    scene.add(cloud);
    clouds.push(cloud);
  }
  // Scarecrows by the track, recycling ahead like the trees.
  const scarecrows = [];
  for (let i = 0; i < 6; i += 1) {
    const crow = buildScarecrow();
    const side = i % 2 === 0 ? -1 : 1;
    crow.position.set(side * 6.4, 0, -30 - i * 34);
    crow.rotation.y = side * 0.4;
    scene.add(crow);
    scarecrows.push(crow);
  }
  // Cornucopias (horns of plenty) by the track, recycling ahead.
  const cornucopias = [];
  for (let i = 0; i < 6; i += 1) {
    const horn = buildCornucopia();
    const side = i % 2 === 0 ? -1 : 1;
    horn.position.set(side * 6.8, 0, -40 - i * 36);
    horn.rotation.y = side * 0.5;
    scene.add(horn);
    cornucopias.push(horn);
  }
  // Falling autumn leaves drifting down around the turkey. Cosmetic only —
  // Math.random, never the gameplay random stream.
  const leafColors = [0xd2691e, 0xb8321e, 0xe8a020, 0xc96a2a];
  const leaves = [];
  for (let i = 0; i < 36; i += 1) {
    const leaf = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.16),
      new THREE.MeshLambertMaterial({ color: leafColors[i % leafColors.length], side: THREE.DoubleSide }),
    );
    leaf.position.set((Math.random() - 0.5) * 24, 1 + Math.random() * 6, -Math.random() * 70);
    leaf.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    leaf.userData.phase = Math.random() * Math.PI * 2;
    scene.add(leaf);
    leaves.push(leaf);
  }
  // A windmill on the horizon that the turkey runs past.
  const windmill = buildWindmill();
  windmill.position.set(26, 0, -340);
  scene.add(windmill);
  // Barns along the way and the Freedom Forest wall at the finish.
  const barn1 = buildBarn();
  barn1.position.set(-20, 0, -90);
  scene.add(barn1);
  const barn2 = buildBarn();
  barn2.position.set(22, 0, -720);
  barn2.rotation.y = Math.PI;
  scene.add(barn2);
  for (let i = 0; i < 24; i += 1) {
    const tree = buildTree(0x2d5a24);
    tree.position.set(-34 + i * 3, 0, -1002 - (i % 2) * 6);
    tree.scale.setScalar(1.6);
    scene.add(tree);
  }
  // A wooden sign at the forest edge.
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 128;
  const signCtx = signCanvas.getContext('2d');
  signCtx.fillStyle = '#5a3a28';
  signCtx.fillRect(0, 0, 512, 128);
  signCtx.fillStyle = '#fff3d6';
  signCtx.font = 'bold 64px system-ui, sans-serif';
  signCtx.textAlign = 'center';
  signCtx.textBaseline = 'middle';
  signCtx.fillText('FREEDOM FOREST', 256, 66);
  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 1.75),
    new THREE.MeshLambertMaterial({ map: signTexture }),
  );
  sign.position.set(0, 3.2, -996);
  scene.add(sign);
  const signPostL = box(0.3, 3.2, 0.3, lambert(0x5a3a28));
  signPostL.position.set(-3, 1.6, -996);
  scene.add(signPostL);
  const signPostR = box(0.3, 3.2, 0.3, lambert(0x5a3a28));
  signPostR.position.set(3, 1.6, -996);
  scene.add(signPostR);
  // The roast turkey on a platter beside the sign: the dinner it escaped.
  const roastPlatter = buildRoastPlatter();
  roastPlatter.position.set(6.5, 0, -992);
  roastPlatter.rotation.y = -0.4;
  scene.add(roastPlatter);

  const turkey = buildTurkey();
  scene.add(turkey);
  const farmer = buildFarmer();
  scene.add(farmer);

  // Entity meshes, one per live entity, keyed by the entity's id.
  const entityMeshes = new Map();
  function buildEntityMesh(kind) {
    if (kind === KIND_OVEN) return buildOven();
    if (kind === KIND_KNIFE_LOW || kind === KIND_KNIFE_HIGH) return buildKnife();
    if (kind === KIND_CORN) return buildCorn();
    return buildPie();
  }
  function entityHeight(kind) {
    if (kind === KIND_KNIFE_LOW) return 0.5;
    if (kind === KIND_KNIFE_HIGH) return 1.65;
    if (kind === KIND_CORN || kind === KIND_PIE) return 1.05;
    return 0;
  }

  // Particles: one Points cloud, refilled from the world's particle pool.
  const particleGeo = new THREE.BufferGeometry();
  const particlePos = new Float32Array(PARTICLE_CAP * 3);
  const particleCol = new Float32Array(PARTICLE_CAP * 3);
  const particleSize = new Float32Array(PARTICLE_CAP);
  const particleAlpha = new Float32Array(PARTICLE_CAP);
  particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3));
  particleGeo.setAttribute('pcolor', new THREE.BufferAttribute(particleCol, 3));
  particleGeo.setAttribute('psize', new THREE.BufferAttribute(particleSize, 1));
  particleGeo.setAttribute('palpha', new THREE.BufferAttribute(particleAlpha, 1));
  const particleMat = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERTEX,
    fragmentShader: PARTICLE_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false;
  scene.add(particlePoints);
  const tmpColor = new THREE.Color();

  // Speed lines: thin streaks that rush past at the screen edges when fast.
  const speedLineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
  const speedLines = [];
  for (let i = 0; i < 24; i += 1) {
    const line = box(0.03, 0.03, 2.6, speedLineMat);
    line.position.set((Math.random() - 0.5) * 16, 0.5 + Math.random() * 5.5, -Math.random() * 60);
    scene.add(line);
    speedLines.push(line);
  }

  // ---- DOM HUD ----
  const $ = (id) => document.getElementById(id);
  const hud = {
    distance: $('hud-distance'),
    stage: $('hud-stage'),
    score: $('hud-score'),
    best: $('hud-best'),
    farmerGap: $('hud-farmer-gap'),
    farmerFill: $('hud-farmer-fill'),
    farmerState: $('hud-farmer-state'),
    farmerMood: $('hud-farmer-mood'),
    lives: $('hud-lives'),
    corn: $('hud-corn'),
    pie: $('hud-pie'),
    speedNum: $('hud-speed-num'),
    speedFill: $('hud-speed-fill'),
    heatNum: $('hud-heat-num'),
    heatFill: $('hud-heat-fill'),
    streakLabel: $('hud-streak-label'),
    streakCombo: $('hud-streak-combo'),
    streakFill: $('hud-streak-fill'),
    streakBest: $('hud-streak-best'),
    wayForest: $('hud-way-forest'),
    wayStageLabel: $('hud-way-stage-label'),
    wayStageVal: $('hud-way-stage-val'),
    wayOven: $('hud-way-oven'),
    trickCombo: $('hud-trick-combo'),
    trickKnife: $('hud-trick-knife'),
    trickCorn: $('hud-trick-corn'),
    speaker: $('hud-speaker'),
    progressFill: $('hud-progress-fill'),
    progressTurkey: $('hud-progress-turkey'),
    progressFarmer: $('hud-progress-farmer'),
    combo: $('hud-combo'),
    message: $('hud-message'),
    callout: $('hud-callout'),
    gaugeSpeed: $('gauge-speed'),
    gaugeCombo: $('gauge-combo'),
    gaugeCorn: $('gauge-corn'),
    gaugePie: $('gauge-pie'),
    gaugeFarmer: $('gauge-farmer'),
    lightJump: $('light-jump'),
    lightDuck: $('light-duck'),
    lightHurt: $('light-hurt'),
    screenTitle: $('screen-title'),
    screenPause: $('screen-pause'),
    screenOver: $('screen-over'),
    titleBest: $('title-best'),
    overTitle: $('over-title'),
    overScore: $('over-score'),
    overBest: $('over-best'),
    overReason: $('over-reason'),
    overGrade: $('over-grade'),
    overGradeLabel: $('over-grade-label'),
    overStamp: $('over-stamp'),
    overTime: $('over-time'),
    overStats: $('over-stats'),
    overGraph: $('over-graph'),
    overLog: $('over-log'),
    goalsList: $('hud-goals'),
  };
  // Build the goals checklist once from the config.
  const goalRows = GOALS.map((goal) => {
    const li = document.createElement('li');
    li.className = 'goal';
    li.innerHTML = '<span class="goal-check">○</span><span class="goal-label"></span><span class="goal-progress"></span>';
    li.querySelector('.goal-label').textContent = goal.label;
    hud.goalsList.appendChild(li);
    return { li, check: li.querySelector('.goal-check'), progress: li.querySelector('.goal-progress') };
  });
  const seen = new Map();
  function setText(el, value) {
    if (!el) return;
    if (seen.get(el) !== value) {
      seen.set(el, value);
      el.textContent = value;
    }
  }
  function setHtml(el, value) {
    if (!el) return;
    if (seen.get(el) !== value) {
      seen.set(el, value);
      el.innerHTML = value;
    }
  }
  function setWidth(el, percent) {
    if (!el) return;
    const value = `${Math.max(0, Math.min(100, percent)).toFixed(1)}%`;
    if (seen.get(el) !== value) {
      seen.set(el, value);
      el.style.width = value;
    }
  }
  function setLeft(el, percent) {
    if (!el) return;
    const value = `${Math.max(0, Math.min(100, percent)).toFixed(1)}%`;
    if (seen.get(el) !== value) {
      seen.set(el, value);
      el.style.left = value;
    }
  }
  function setClass(el, name, on) {
    if (!el) return;
    const key = `${el.id}:${name}`;
    if (seen.get(key) !== on) {
      seen.set(key, on);
      el.classList.toggle(name, on);
    }
  }

  let shakeTime = 0;
  let lastCallout = null;
  let lastOverKey = null; // the run the end screen last painted, so it repaints only on a new run
  const skyColor = new THREE.Color(STAGES[0].sky);
  const fogColor = new THREE.Color(STAGES[0].fog);

  /**
   * The end screen's grade, from the run itself. Thresholds, stated so the grade is honest:
   * S — won, all 3 lives, 5+ goals, score 1500+; A — won with 2+ lives;
   * B — won battered, or caught at 650 m or more (so close); C — caught before 650 m.
   */
  export function computeGrade(state, goalsDone) {
    const dist = Math.floor(state.distance);
    const score = Math.floor(state.score);
    if (state.won && state.lives === 3 && goalsDone >= 5 && score >= 1500) {
      return { letter: 'S', label: 'LEGENDARY ESCAPE' };
    }
    if (state.won && state.lives >= 2) return { letter: 'A', label: 'CLEAN GETAWAY' };
    if (state.won) return { letter: 'B', label: 'BATTERED BUT FREE' };
    if (dist >= 650) return { letter: 'B', label: 'SO CLOSE TO FREEDOM' };
    return { letter: 'C', label: 'DINNER IS SERVED' };
  }

  /** The chase graph: turkey distance vs farmer distance over the run, from the recorded samples. */
  function drawChaseGraph(canvas, state) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const n = state.chaseCount;
    const maxDist = Math.max(100, n > 0 ? state.chaseDist[n - 1] : 100);
    const xFor = (i) => 28 + (i / Math.max(1, n - 1)) * (W - 36);
    const yFor = (d) => H - 14 - (Math.max(0, d) / maxDist) * (H - 28);
    // Gridlines every 250 m.
    ctx.strokeStyle = 'rgba(201,168,106,0.25)';
    ctx.fillStyle = '#c9a86a';
    ctx.font = '10px system-ui, sans-serif';
    ctx.lineWidth = 1;
    for (let d = 250; d < maxDist; d += 250) {
      const y = yFor(d);
      ctx.beginPath(); ctx.moveTo(28, y); ctx.lineTo(W - 6, y); ctx.stroke();
      ctx.fillText(`${d}`, 4, y + 3);
    }
    ctx.fillText('m', 4, 12);
    if (n < 2) {
      ctx.fillStyle = '#c9a86a';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('No chase data yet — run to record the chase.', 28, H / 2);
      return;
    }
    // Farmer line (red): turkey distance minus the gap, closing in from below.
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#e5534b';
    ctx.beginPath();
    for (let i = 0; i < n; i += 1) {
      const x = xFor(i);
      const y = yFor(state.chaseDist[i] - state.chaseGap[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // Turkey line (amber).
    ctx.strokeStyle = '#f2a93b';
    ctx.beginPath();
    for (let i = 0; i < n; i += 1) {
      const x = xFor(i);
      const y = yFor(state.chaseDist[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // End marker: a flag for an escape, a red X for a catch.
    const endX = xFor(n - 1);
    const endY = yFor(state.chaseDist[n - 1]);
    ctx.lineWidth = 2;
    if (state.won) {
      ctx.strokeStyle = '#7fb069';
      ctx.beginPath(); ctx.moveTo(endX, endY); ctx.lineTo(endX, endY - 12); ctx.stroke();
      ctx.fillStyle = '#7fb069';
      ctx.beginPath(); ctx.moveTo(endX, endY - 12); ctx.lineTo(endX + 9, endY - 9); ctx.lineTo(endX, endY - 6); ctx.closePath(); ctx.fill();
    } else {
      ctx.strokeStyle = '#e5534b';
      ctx.beginPath();
      ctx.moveTo(endX - 5, endY - 5); ctx.lineTo(endX + 5, endY + 5);
      ctx.moveTo(endX + 5, endY - 5); ctx.lineTo(endX - 5, endY + 5);
      ctx.stroke();
    }
    ctx.fillStyle = '#c9a86a';
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(state.won ? 'ESCAPED at 1000 m' : `CAUGHT at ${Math.floor(state.distance)} m`, 28, H - 2);
  }

  function updateHud(state, screen, best, goals, runLog) {
    const dist = Math.floor(state.distance);
    setText(hud.distance, `${dist} m`);
    setText(hud.stage, STAGES[state.stageIndex].name);
    setText(hud.score, Math.floor(state.score).toLocaleString('en-US'));
    setText(hud.best, `BEST ${Math.floor(best).toLocaleString('en-US')}`);
    setText(hud.farmerGap, `${state.farmerGap.toFixed(1)} m`);
    setWidth(hud.farmerFill, (1 - state.farmerGap / 16) * 100);
    setText(hud.farmerState, state.farmerGap < 6 ? 'LUNGING!' : state.farmerGap < 10 ? 'CLOSING IN' : 'FALLING BACK');
    setClass(hud.farmerState, 'danger', state.farmerGap < 6);
    setText(hud.farmerMood, state.farmerGap < 6 ? 'FURIOUS — lunging!' : state.farmerGap < 10 ? 'Getting impatient.' : state.farmerGap < 13 ? 'Hungry, but patient.' : 'Strolling. For now.');
    // Lives are drumsticks: a lost life is a greyed-out drumstick.
    let livesHtml = '';
    for (let i = 0; i < 3; i += 1) livesHtml += i < state.lives ? '<span>🍗</span>' : '<span class="lost">🍗</span>';
    setHtml(hud.lives, livesHtml);
    setText(hud.corn, `${state.cornCollected}`);
    setText(hud.pie, `${state.pieCollected}`);
    const kmh = Math.round(state.speed * 3.6);
    setText(hud.speedNum, `${kmh}`);
    setWidth(hud.speedFill, (state.speed / 23) * 100);
    // Oven heat: hotter deeper in, and spiking when an oven is just ahead.
    const hudTurkeyZ = -state.distance;
    let nearOven = false;
    for (const entity of state.entities) {
      if (!entity.active || entity.kind !== KIND_OVEN) continue;
      const ahead = hudTurkeyZ - entity.z;
      if (ahead >= 0 && ahead < 40) { nearOven = true; break; }
    }
    const heat = Math.min(540, Math.round(280 + state.stageIndex * 40 + state.speed * 3 + (nearOven ? 60 : 0)));
    setText(hud.heatNum, `${heat}°F`);
    setWidth(hud.heatFill, ((heat - 250) / 300) * 100);
    // Cool streak ladder.
    let streak = STREAK_LEVELS[0];
    for (const level of STREAK_LEVELS) if (state.combo >= level.at) streak = level;
    setText(hud.streakLabel, streak.label);
    setText(hud.streakCombo, state.combo > 0 ? `x${state.combo}` : '');
    setWidth(hud.streakFill, (state.combo / 9) * 100);
    setText(hud.streakBest, `BEST COMBO x${state.bestCombo}`);
    setWidth(hud.progressFill, (dist / WIN_DISTANCE) * 100);
    setLeft(hud.progressTurkey, (dist / WIN_DISTANCE) * 100);
    setLeft(hud.progressFarmer, Math.max(0, (dist - state.farmerGap) / WIN_DISTANCE) * 100);
    setText(hud.combo, state.combo > 1 ? `COMBO x${state.combo}` : '');
    setText(hud.message, state.message);
    setText(hud.gaugeSpeed, `${kmh}`);
    setText(hud.gaugeCombo, state.combo > 1 ? `x${state.combo}` : '—');
    setText(hud.gaugeCorn, `${state.cornCollected}`);
    setText(hud.gaugePie, `${state.pieCollected}`);
    setText(hud.gaugeFarmer, `${state.farmerGap.toFixed(1)}m`);
    // Ways out: the forest, the next stage, the ovens left to dodge.
    setText(hud.wayForest, `${Math.max(0, WIN_DISTANCE - dist)} m`);
    let nextStage = null;
    for (const stage of STAGES) if (stage.from > dist) { nextStage = stage; break; }
    if (nextStage) {
      // "FREEDOM FOREST" is too long for the panel's one line; shorten it.
      const shortName = nextStage.name === 'FREEDOM FOREST' ? 'FOREST' : nextStage.name;
      setText(hud.wayStageLabel, `Next: ${shortName}`);
      setText(hud.wayStageVal, `${nextStage.from - dist} m`);
    } else {
      setText(hud.wayStageLabel, 'Next: Freedom Forest');
      setText(hud.wayStageVal, 'HERE');
    }
    setText(hud.wayOven, `${Math.min(5, state.ovenDodged)}/5`);
    // Tricks: the turkey's live bag of tricks.
    setText(hud.trickCombo, state.combo > 0 ? `x${state.combo}` : '—');
    setText(hud.trickKnife, `${state.knifeDodged}`);
    setText(hud.trickCorn, `${state.cornCollected}`);
    // Dialogue bar: who is speaking.
    setText(hud.speaker, state.speaker === 'FARMER' ? 'FARMER' : 'TIP');
    setClass(hud.speaker, 'farmer', state.speaker === 'FARMER');
    setClass(hud.lightJump, 'on', state.y === 0 && !state.ducking);
    setClass(hud.lightDuck, 'on', state.ducking);
    setClass(hud.lightHurt, 'on', state.invulnerable > 0);
    // Goals checklist.
    for (let i = 0; i < goals.length; i += 1) {
      const row = goalRows[i];
      const goal = goals[i];
      setText(row.check, goal.done ? '✓' : '○');
      setText(row.progress, `${Math.min(goal.progress, goal.target)}/${goal.target}`);
      setClass(row.li, 'done', goal.done);
    }
    // Big centre callout, re-triggered when it changes.
    if (state.callout !== lastCallout) {
      lastCallout = state.callout;
      if (state.callout) {
        hud.callout.textContent = state.callout;
        hud.callout.classList.remove('pop');
        void hud.callout.offsetWidth; // restart the animation
        hud.callout.classList.add('pop');
        hud.callout.style.opacity = '1';
      } else {
        hud.callout.style.opacity = '0';
      }
    }
    // Screens.
    setClass(hud.screenTitle, 'hidden', screen !== SCREEN_TITLE);
    setClass(hud.screenPause, 'hidden', screen !== SCREEN_PAUSED);
    setClass(hud.screenOver, 'hidden', screen !== SCREEN_OVER);
    if (screen === SCREEN_TITLE) setText(hud.titleBest, `BEST ${Math.floor(best).toLocaleString('en-US')}`);
    if (screen === SCREEN_OVER) {
      setText(hud.overTitle, state.won ? 'ESCAPED!' : 'CAUGHT!');
      setText(hud.overReason, state.won
        ? 'The turkey reached Freedom Forest — Thanksgiving is cancelled!'
        : 'The farmer caught the turkey. Dinner is served... almost.');
      const done = goals.filter((g) => g.done).length;
      const grade = computeGrade(state, done);
      // The end screen paints once per run; the key is what changed since last time.
      const overKey = `${state.won ? 'W' : 'C'}|${Math.floor(state.score)}|${state.logCount}|${state.chaseCount}`;
      if (overKey !== lastOverKey) {
        lastOverKey = overKey;
        setText(hud.overGrade, grade.letter);
        hud.overGrade.className = `medal ${grade.letter.toLowerCase()}`;
        setText(hud.overGradeLabel, grade.label);
        setText(hud.overScore, `SCORE ${Math.floor(state.score).toLocaleString('en-US')}`);
        setText(hud.overBest, `BEST ${Math.floor(best).toLocaleString('en-US')}`);
        setClass(hud.overStamp, 'hidden', !state.newBest);
        const mins = Math.floor(state.elapsed / 60);
        const secs = Math.floor(state.elapsed % 60);
        const clock = `${mins}:${String(secs).padStart(2, '0')}`;
        setText(hud.overTime, `TIME ${clock}`);
        let livesHtml = '';
        for (let i = 0; i < 3; i += 1) livesHtml += i < state.lives ? '<span>🍗</span>' : '<span class="lost">🍗</span>';
        const statRows = [
          ['Distance', `${dist} m`],
          ['Time', clock],
          ['Lives left', livesHtml],
          ['Corn', `${state.cornCollected}`],
          ['Pumpkin pie', `${state.pieCollected}`],
          ['Ovens dodged', `${state.ovenDodged}`],
          ['Knives dodged', `${state.knifeDodged}`],
          ['Close calls', `${state.closeCalls}`],
          ['Best streak', `x${state.bestCombo}`],
          ['Goals', `${done}/${goals.length}`],
        ];
        setHtml(hud.overStats, statRows.map(([k, v]) => `<div class="stat"><span class="k">${k}</span><span class="v">${v}</span></div>`).join(''));
        const entries = runLog || [];
        setHtml(hud.overLog, entries.length > 0
          ? entries.map((e) => `<li><span class="dist">${e.dist} m</span>${e.text}</li>`).join('')
          : '<li><span class="dist">—</span>Nothing to report — the turkey barely got going.</li>');
        drawChaseGraph(hud.overGraph, state);
      }
    }
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  function recycle(list, turkeyZ, span, randomizeX) {
    for (const item of list) {
      if (item.position.z > turkeyZ + 15) {
        item.position.z -= span;
        if (randomizeX) {
          const side = item.position.x < 0 ? -1 : 1;
          item.position.x = side * (8 + Math.random() * 22);
        }
      }
    }
  }

  /** Paint one frame: the 3D scene, then the HUD for the screen the game is on. */
  function draw(state, screen, best, goals, time, runLog) {
    const turkeyZ = -state.distance;
    // Stage colours drift toward the current stage's palette.
    const stage = STAGES[state.stageIndex];
    skyColor.lerp(new THREE.Color(stage.sky), 0.02);
    fogColor.lerp(new THREE.Color(stage.fog), 0.02);
    scene.background = skyColor;
    scene.fog.color = fogColor;

    // Camera behind the turkey, with a shake that decays after a hit.
    shakeTime = Math.max(0, shakeTime - 0.016);
    const shakeX = shakeTime > 0 ? (Math.random() - 0.5) * shakeTime * 0.9 : 0;
    const shakeY = shakeTime > 0 ? (Math.random() - 0.5) * shakeTime * 0.6 : 0;
    camera.position.set(state.x * 0.45 + shakeX, 5.0 + state.y * 0.15 + shakeY, turkeyZ + 9.5);
    camera.lookAt(state.x * 0.6, 1.0, turkeyZ - 14);
    sun.position.set(state.x + 25, 55, turkeyZ + 30);
    sun.target.position.set(state.x, 0, turkeyZ - 20);

    // Turkey: run cycle, lean, jump pitch, duck squash, invulnerable blink.
    const runPhase = state.elapsed * 12;
    turkey.position.set(state.x, state.y + Math.abs(Math.sin(runPhase)) * 0.07, turkeyZ);
    turkey.rotation.z = -(LANES[state.lane] - state.x) * 0.1;
    turkey.rotation.x = state.y > 0 ? -0.12 : 0;
    turkey.scale.y = state.ducking ? 0.62 : 1;
    turkey.visible = state.invulnerable === 0 || Math.floor(state.invulnerable * 10) % 2 === 1;
    const ud = turkey.userData;
    ud.legL.rotation.x = Math.sin(runPhase) * 0.75;
    ud.legR.rotation.x = -Math.sin(runPhase) * 0.75;
    const flap = state.y > 0 ? 0.6 + Math.sin(state.elapsed * 22) * 0.5 : 0;
    ud.wingL.rotation.z = flap;
    ud.wingR.rotation.z = -flap;

    // Farmer: chases behind, lunges when close. The gameplay gap (up to 16 m)
    // is compressed for the camera so the farmer is always visible looming at
    // the bottom of the frame; the HUD shows the true distance. He runs a step
    // to the turkey's left so the turkey stays in full view.
    const visualGap = 2.2 + (state.farmerGap - FARMER.catchGap) * 0.22;
    const farmerZ = turkeyZ + visualGap;
    farmer.position.set(state.x * 0.7 - 1.3, 0, farmerZ);
    const fPhase = state.elapsed * 11;
    const fd = farmer.userData;
    const lunging = state.farmerGap < 6;
    fd.legL.rotation.x = Math.sin(fPhase) * 0.85;
    fd.legR.rotation.x = -Math.sin(fPhase) * 0.85;
    fd.armL.rotation.x = lunging ? -1.3 : -Math.sin(fPhase) * 0.85;
    fd.armR.rotation.x = lunging ? -1.3 : Math.sin(fPhase) * 0.85;
    farmer.rotation.x = lunging ? 0.28 : 0.06;

    // Entities: create, move, spin, remove.
    const seenIds = new Set();
    for (const entity of state.entities) {
      if (!entity.active) continue;
      seenIds.add(entity.id);
      let mesh = entityMeshes.get(entity.id);
      if (!mesh) {
        mesh = buildEntityMesh(entity.kind);
        scene.add(mesh);
        entityMeshes.set(entity.id, mesh);
      }
      const baseY = entityHeight(entity.kind);
      const bob = (entity.kind === KIND_CORN || entity.kind === KIND_PIE)
        ? Math.sin(time * 2.4 + entity.id) * 0.14
        : 0;
      mesh.position.set(LANES[entity.lane], baseY + bob, entity.z);
      if (entity.kind === KIND_KNIFE_LOW || entity.kind === KIND_KNIFE_HIGH) {
        mesh.rotation.y += 0.22;
      } else if (entity.kind === KIND_CORN || entity.kind === KIND_PIE) {
        mesh.rotation.y += 0.03;
      }
      if (entity.kind === KIND_OVEN) {
        const glow = mesh.userData.door.material;
        glow.emissiveIntensity = 1.4 + Math.sin(time * 3 + entity.id) * 0.6;
      }
    }
    for (const [id, mesh] of entityMeshes) {
      if (!seenIds.has(id)) {
        scene.remove(mesh);
        entityMeshes.delete(id);
      }
    }

    // Particles.
    let pCount = 0;
    for (const p of state.particles) {
      if (!p.active) continue;
      const i3 = pCount * 3;
      particlePos[i3] = p.x;
      particlePos[i3 + 1] = p.y;
      particlePos[i3 + 2] = p.z;
      tmpColor.setHex(p.color);
      particleCol[i3] = tmpColor.r;
      particleCol[i3 + 1] = tmpColor.g;
      particleCol[i3 + 2] = tmpColor.b;
      particleSize[pCount] = p.size;
      particleAlpha[pCount] = Math.max(0, p.life / p.maxLife);
      pCount += 1;
    }
    particleGeo.setDrawRange(0, pCount);
    particleGeo.attributes.position.needsUpdate = true;
    particleGeo.attributes.pcolor.needsUpdate = true;
    particleGeo.attributes.psize.needsUpdate = true;
    particleGeo.attributes.palpha.needsUpdate = true;

    // Speed lines rush past when the turkey is fast.
    speedLineMat.opacity = Math.max(0, Math.min(0.5, (state.speed - 13) / 18));
    for (const line of speedLines) {
      line.position.z += state.speed * 2.2 * 0.016;
      if (line.position.z > turkeyZ + 10) {
        line.position.z = turkeyZ - 45 - Math.random() * 40;
        line.position.x = (Math.random() - 0.5) * 16;
        line.position.y = 0.5 + Math.random() * 5.5;
      }
    }

    // Environment recycling.
    recycle(fences, turkeyZ, RECYCLE_SPAN, false);
    recycle(trees, turkeyZ, RECYCLE_SPAN, true);
    recycle(hayBales, turkeyZ, RECYCLE_SPAN, false);
    recycle(pumpkins, turkeyZ, RECYCLE_SPAN, false);
    recycle(clouds, turkeyZ, 300, false);
    for (const cloud of clouds) cloud.position.x += 0.01;
    recycle(scarecrows, turkeyZ, RECYCLE_SPAN, false);
    recycle(cornucopias, turkeyZ, RECYCLE_SPAN, false);
    // Falling leaves drift down and sway, recycling ahead of the turkey.
    for (const leaf of leaves) {
      leaf.position.y -= 0.014;
      leaf.position.x += Math.sin(time * 1.4 + leaf.userData.phase) * 0.012;
      leaf.rotation.z += 0.02;
      if (leaf.position.y < 0.1) leaf.position.y = 6 + Math.random() * 2;
      if (leaf.position.z > turkeyZ + 12) {
        leaf.position.z -= 80;
        leaf.position.x = (Math.random() - 0.5) * 24;
        leaf.position.y = 5 + Math.random() * 3;
      }
    }
    windmill.userData.blades.rotation.z += 0.02;

    updateHud(state, screen, best, goals, runLog);
    renderer.render(scene, camera);
  }

  return {
    draw,
    shake(amount) {
      shakeTime = Math.max(shakeTime, amount);
    },
  };
}
