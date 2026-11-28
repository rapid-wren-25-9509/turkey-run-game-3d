// Turkey Escape 3D — the entrypoint (Node 22, standard library only). The game
// is this directory's game/ folder: plain static files a desktop browser loads
// offline (game/index.html and its ES modules, Three.js vendored as a minified
// build under game/vendor/, no network request). This program hands the entry
// in: it copies game/ and screenshots/ from beside this file to /output and
// writes /output/dossier.json, the summary the judge reads, with the vendored
// make.fun library.
//
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// Where the repository lives on disk, and where the handed-in entry goes:
// /output inside the grader, or MAKEFUN_OUTPUT_DIR when run outside it.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Copy the game and its screenshots into the output folder, then write the dossier. */
function handIn() {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
  const shotsOut = join(outDir, 'screenshots');
  mkdirSync(shotsOut, { recursive: true });
  const shotsIn = join(repoRoot, 'screenshots');
  if (existsSync(shotsIn)) cpSync(shotsIn, shotsOut, { recursive: true });
  // The scorer's caps, from the kit's reference/gate.json: text_max_bytes is the
  // only one that shapes the dossier's bytes; the rest refuse an entry the
  // scorer would refuse (too many or too large screenshots, too many game files,
  // too many game bytes, or a game path over the limit).
  const dossier = buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier);
}

handIn();
