// Two-phase cube solver (own implementation). Phase 1: twist/flip/slice-position to the <U,D,R2,L2,F2,B2> subgroup;
// phase 2: corner perm / UD-edge perm / slice perm inside it. Search cost is counted in nodes, never in time.
import { Cube } from './cube.mjs';

const P2 = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16]; // U U2 U' D D2 D' R2 F2 L2 B2
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040];

function rankPerm(a, off, n) {
  let r = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (a[off + j] < a[off + i]) c++;
    r += c * FACT[n - 1 - i];
  }
  return r;
}
function unrankPerm(r, n) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const out = [];
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (r / f) | 0;
    r -= q * f;
    out.push(avail.splice(q, 1)[0]);
  }
  return out;
}

const sliceMasks = [];
const sliceIdx = new Int16Array(4096).fill(-1);
for (let m = 0; m < 4096; m++) {
  let c = 0;
  for (let b = 0; b < 12; b++) if (m >> b & 1) c++;
  if (c === 4) { sliceIdx[m] = sliceMasks.length; sliceMasks.push(m); }
}
const SOLVED_SLICE = sliceIdx[0xf00];

const twistOf = (c) => { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + c.co[i]; return t; };
const flipOf = (c) => { let t = 0; for (let i = 0; i < 11; i++) t = t * 2 + c.eo[i]; return t; };
const sliceOf = (c) => { let m = 0; for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) m |= 1 << i; return sliceIdx[m]; };

let T = null;

function bfs(size, nmoves, mt, start, nA) {
  const d = new Int8Array(size).fill(-1);
  d[start] = 0;
  let front = [start];
  let depth = 0;
  while (front.length) {
    const nxt = [];
    for (const s of front) {
      const a = (s / nA) | 0, b = s % nA;
      for (let m = 0; m < nmoves; m++) {
        const na = mt.a[a * nmoves + m], nb = mt.b[b * nmoves + m];
        const ns = na * nA + nb;
        // pruning table index = X * nA + slice ; here a = X, b = slice (nA = slice count)
        if (d[ns] < 0) { d[ns] = depth + 1; nxt.push(ns); }
      }
    }
    front = nxt;
    depth++;
  }
  return d;
}

export function initTables() {
  if (T) return T;
  const t = {};
  const mk = (n, dec, enc, nm, moves) => {
    const tab = new Int32Array(n * nm);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < nm; k++) {
        const c = dec(i);
        c.turn(moves[k]);
        tab[i * nm + k] = enc(c);
      }
    }
    return tab;
  };
  const all = []; for (let i = 0; i < 18; i++) all.push(i);
  t.twist = mk(2187, (x) => { const c = new Cube(); let s = 0; for (let i = 6; i >= 0; i--) { c.co[i] = x % 3; s += c.co[i]; x = (x / 3) | 0; } c.co[7] = (3 - s % 3) % 3; return c; }, twistOf, 18, all);
  t.flip = mk(2048, (x) => { const c = new Cube(); let s = 0; for (let i = 10; i >= 0; i--) { c.eo[i] = x & 1; s += c.eo[i]; x >>= 1; } c.eo[11] = s & 1; return c; }, flipOf, 18, all);
  t.slice = mk(495, (x) => {
    const c = new Cube(); const m = sliceMasks[x]; let s = 8, o = 0;
    for (let i = 0; i < 12; i++) c.ep[i] = (m >> i & 1) ? s++ : o++;
    return c;
  }, sliceOf, 18, all);
  // phase 2 tables
  t.cp = mk(40320, (x) => { const c = new Cube(); c.cp = unrankPerm(x, 8); return c; }, (c) => rankPerm(c.cp, 0, 8), 10, P2);
  t.ud = mk(40320, (x) => { const c = new Cube(); const p = unrankPerm(x, 8); for (let i = 0; i < 8; i++) c.ep[i] = p[i]; return c; }, (c) => rankPerm(c.ep, 0, 8), 10, P2);
  t.ss = mk(24, (x) => { const c = new Cube(); const p = unrankPerm(x, 4); for (let i = 0; i < 4; i++) c.ep[8 + i] = 8 + p[i]; return c; }, (c) => { const a = [c.ep[8] - 8, c.ep[9] - 8, c.ep[10] - 8, c.ep[11] - 8]; return rankPerm(a, 0, 4); }, 10, P2);
  // phase 1 pruning: X*495+slice
  t.pTS = bfs(2187 * 495, 18, { a: t.twist, b: t.slice }, 0 * 495 + SOLVED_SLICE, 495);
  t.pFS = bfs(2048 * 495, 18, { a: t.flip, b: t.slice }, 0 * 495 + SOLVED_SLICE, 495);
  // phase 2 pruning: X*24+ss
  t.pCS = bfs(40320 * 24, 10, { a: t.cp, b: t.ss }, 0, 24);
  t.pUS = bfs(40320 * 24, 10, { a: t.ud, b: t.ss }, 0, 24);
  T = t;
  return t;
}

const NAME = (m) => 'URFDLB'[(m / 3) | 0] + ['', '2', "'"][m % 3];
export { NAME };

function inverseCube(c) {
  const r = new Cube();
  for (let i = 0; i < 8; i++) { r.cp[c.cp[i]] = i; r.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { r.ep[c.ep[i]] = i; r.eo[c.ep[i]] = c.eo[i]; }
  return r;
}

/** Shortest-found solution of `cube` as move numbers, spending at most `budget` search nodes. */
export function solveBudget(cube, budget, startMax = 24) {
  const t = initTables();
  const { twist, flip, slice, cp, ud, ss, pTS, pFS, pCS, pUS } = t;
  let best = null;
  let bestLen = startMax + 1;
  let nodes = 0;
  const path = new Int8Array(40);
  const p2path = new Int8Array(40);
  let p2sol = null;
  let c0cube = null;

  function p2dfs(a, b, s, depth, limit, last) {
    nodes++;
    const h = Math.max(pCS[a * 24 + s], pUS[b * 24 + s]);
    if (h > limit - depth) return false;
    if (a === 0 && b === 0 && s === 0) return true;
    for (let k = 0; k < 10; k++) {
      const m = P2[k];
      const f = (m / 3) | 0;
      if (last >= 0 && (f === last || f === last - 3)) continue;
      p2path[depth] = m;
      if (p2dfs(cp[a * 10 + k], ud[b * 10 + k], ss[s * 10 + k], depth + 1, limit, f)) return true;
    }
    return false;
  }

  function leaf(d) {
    const c = c0cube.clone();
    for (let i = 0; i < d; i++) c.turn(path[i]);
    const a = rankPerm(c.cp, 0, 8);
    const b = rankPerm(c.ep, 0, 8);
    const s = rankPerm([c.ep[8] - 8, c.ep[9] - 8, c.ep[10] - 8, c.ep[11] - 8], 0, 4);
    const last = d ? ((path[d - 1] / 3) | 0) : -1;
    const maxP2 = bestLen - 1 - d;
    if (maxP2 < 0) return;
    for (let lim = 0; lim <= maxP2; lim++) {
      if (nodes > budget) return;
      if (p2dfs(a, b, s, 0, lim, last)) {
        const sol = [];
        for (let i = 0; i < d; i++) sol.push(path[i]);
        for (let i = 0; i < lim; i++) sol.push(p2path[i]);
        // p2dfs stops at first goal at exactly depth where coords zero; trim to real length
        best = sol; bestLen = sol.length;
        return;
      }
    }
  }

  function p1dfs(tw, fl, sl, depth, limit, last) {
    nodes++;
    if (nodes > budget) return;
    const h = Math.max(pTS[tw * 495 + sl], pFS[fl * 495 + sl]);
    if (h > limit - depth) return;
    if (depth === limit) {
      if (tw === 0 && fl === 0 && sl === SOLVED_SLICE) leaf(depth);
      return;
    }
    if (depth + h + 0 >= bestLen) return;
    for (let m = 0; m < 18; m++) {
      const f = (m / 3) | 0;
      if (last >= 0 && (f === last || f === last - 3)) continue;
      path[depth] = m;
      p1dfs(twist[tw * 18 + m], flip[fl * 18 + m], slice[sl * 18 + m], depth + 1, limit, f);
      if (nodes > budget) return;
    }
  }

  c0cube = cube;
  const tw0 = twistOf(cube), fl0 = flipOf(cube), sl0 = sliceOf(cube);
  for (let lim = 0; lim < bestLen && nodes <= budget; lim++) p1dfs(tw0, fl0, sl0, 0, lim, -1);
  return best;
}

/** Search the cube and its inverse with the node budget split between them; the shorter solution wins. */
export function solve(cube, budget) {
  const half = budget >> 1;
  const a = solveBudget(cube, half);
  const inv = solveBudget(inverseCube(cube), half, a ? a.length - 1 : 24);
  let best = a;
  if (inv) {
    const rev = inv.slice().reverse().map((m) => ((m / 3) | 0) * 3 + (2 - (m % 3)));
    if (!best || rev.length < best.length) best = rev;
  }
  return best;
}
