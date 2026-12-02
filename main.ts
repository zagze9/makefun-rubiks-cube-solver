// Own two-phase solver: tables built at start, then a node-budgeted search (never the clock) on each cube and its inverse.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube } from './cube.mjs';
import { initTables, solve, NAME } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const BUDGET = Number(process.env.RUBIK_BUDGET ?? 90000000);
initTables();
for (const id of readdirSync(I).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  let out = '';
  if (cube !== null) {
    const sol = solve(cube, BUDGET);
    if (sol && new Cube(cube).apply(sol).isSolved()) out = sol.map(NAME).join(' ');
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), out + '\n');
}
