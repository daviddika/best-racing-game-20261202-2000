// main.ts — hand-in program for the APEX DRIFT make.fun entry
// (best-racing-game-20261202-2000).
//
// Run it from the repository root with Node 22+:
//
//   node --experimental-strip-types main.ts
//
// What it does, in order:
//   1. Works out where it lives (the repo root) and where the hand-in goes
//      (MAKEFUN_OUTPUT_DIR, or /output when that is unset).
//   2. Copies the playable game (game/) and the staged screenshots
//      (screenshots/) from beside this file into the output directory.
//   3. Runs a pre-flight check over the copies (index.html present and
//      under 1 MiB, screenshots PNG/JPEG and under the per-image cap,
//      game/ under the file and byte caps) and reports problems plainly.
//   4. Asks vendor/makefun-game.ts to build the entry dossier from the
//      output directory and writes it as dossier.json next to the copies.
//
// The scorer runs this same file, byte for byte, on what is handed in, and
// requires dossier.json to equal what buildDossier writes from game/ and
// screenshots/ — so this program never edits a game file or a screenshot on
// the way through; it copies them exactly and lets the vendor code describe
// them.
//
// NOTE ON vendor/: the vendor/makefun-game.ts module is NOT written by the
// builders and is NOT copied in by this program. It is placed here by the
// coordinator from the fresh make.fun kit, unchanged, before this program
// runs. If it is missing, this program fails loudly instead of guessing.
//
// Standard library only: node:fs, node:path, node:url. No network, no
// spending, no signatures — this program only reads the repo and writes
// the output directory.

import { createHash } from 'node:crypto';
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

// ---------------------------------------------------------------------------
// Caps — the same numbers the bounty's gate.json hands the scorer. Passing
// them here makes this program fail in exactly the places the scorer would,
// instead of handing in something the scorer then refuses.
// ---------------------------------------------------------------------------

const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const INDEX_HTML_MAX_BYTES = 1048576;
const MAX_SCREENSHOTS = 4;
const MAX_SHOT_BYTES = 262144;

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

// --- pre-flight: the copies must already satisfy the gate -----------------

function preflight(): void {
  const gameDir = join(outDir, 'game');
  const indexPath = join(gameDir, 'index.html');
  if (!existsSync(indexPath)) fail('game/index.html is missing');
  const indexBytes = statSync(indexPath).size;
  if (indexBytes > INDEX_HTML_MAX_BYTES) {
    fail(`game/index.html is ${indexBytes} bytes (max ${INDEX_HTML_MAX_BYTES})`);
  }
  // game/ tree: file count and total bytes.
  let files = 0;
  let bytes = 0;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.isFile()) {
        files += 1;
        bytes += statSync(p).size;
      } else fail(`game/${p.slice(gameDir.length + 1)} is not a plain file`);
    }
  };
  walk(gameDir);
  if (files > DOSSIER_CAPS.game_max_files) fail(`game/ has ${files} files (max ${DOSSIER_CAPS.game_max_files})`);
  if (bytes > DOSSIER_CAPS.game_max_bytes) fail(`game/ is ${bytes} bytes (max ${DOSSIER_CAPS.game_max_bytes})`);

  // screenshots/: 3-4 PNG/JPEG files, each under the cap.
  const shotsDir = join(outDir, 'screenshots');
  if (!existsSync(shotsDir)) fail('screenshots/ is missing');
  const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
  if (shots.length < 3 || shots.length > MAX_SCREENSHOTS) {
    fail(`screenshots/ has ${shots.length} images (need 3-${MAX_SCREENSHOTS})`);
  }
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    const p = join(shotsDir, name);
    const size = statSync(p).size;
    if (size > MAX_SHOT_BYTES) fail(`screenshots/${name} is ${size} bytes (max ${MAX_SHOT_BYTES})`);
    const head = Buffer.alloc(8);
    const fd = openSync(p, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) fail(`screenshots/${name} is neither PNG nor JPEG`);
  }
  console.log(`main.ts: pre-flight ok: game/ ${files} files, ${bytes} bytes; screenshots/ ${shots.join(', ')}`);
}

// --- copy, pre-flight, dossier --------------------------------------------

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

preflight();

const vendorPath = join(here, 'vendor', 'makefun-game.ts');
if (!existsSync(vendorPath)) {
  fail('vendor/makefun-game.ts is missing (copy it from the fresh kit, unchanged)');
}
console.log(`main.ts: vendor/makefun-game.ts sha256 ${sha256File(vendorPath).slice(0, 16)}…`);

try {
  const dossier = buildDossier(outDir, DOSSIER_CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`main.ts: wrote dossier.json (${Buffer.byteLength(dossier)} bytes)`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: buildDossier refuses this entry: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
