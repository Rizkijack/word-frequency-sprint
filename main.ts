// Top-10 word frequency, as fast as plain Node.js can do it.
// The input is ASCII text: words are runs of a-z, everything else separates them.
// We scan the file bytes once, keep the words in an open-addressing hash table
// (offset, length, count) so no string is built per word, then keep the best ten.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const IN_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const file = readdirSync(IN_DIR).find((name) => name.endsWith('.in'));
const id = file.slice(0, -'.in'.length);
const buf = readFileSync(join(IN_DIR, file));
const n = buf.length;

// --- the table: three parallel arrays over power-of-two slots -----------------
let cap = 1 << 14;
let mask = cap - 1;
let offs = new Uint32Array(cap);
let lens = new Uint32Array(cap);
let cnts = new Uint32Array(cap);
let used = 0;

function hashWord(off, len) {
  let h = 2166136261;
  for (let i = 0; i < len; i++) {
    h ^= buf[off + i];
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function sameWord(aOff, aLen, bOff, bLen) {
  if (aLen !== bLen) return false;
  for (let i = 0; i < aLen; i++) if (buf[aOff + i] !== buf[bOff + i]) return false;
  return true;
}

function grow() {
  const oldOffs = offs;
  const oldLens = lens;
  const oldCnts = cnts;
  const oldCap = cap;
  cap *= 2;
  mask = cap - 1;
  offs = new Uint32Array(cap);
  lens = new Uint32Array(cap);
  cnts = new Uint32Array(cap);
  for (let s = 0; s < oldCap; s++) {
    const len = oldLens[s];
    if (len === 0) continue;
    let p = hashWord(oldOffs[s], len) & mask;
    while (lens[p] !== 0) p = (p + 1) & mask;
    offs[p] = oldOffs[s];
    lens[p] = len;
    cnts[p] = oldCnts[s];
  }
}

// --- one pass over the bytes ---------------------------------------------------
let i = 0;
while (i < n) {
  while (i < n && (buf[i] < 97 || buf[i] > 122)) i++;
  const start = i;
  while (i < n && buf[i] >= 97 && buf[i] <= 122) i++;
  const len = i - start;
  if (len === 0) continue;
  // The hot loop hashes in place: one FNV-1a pass over the word's bytes.
  let h = 2166136261;
  for (let k = start; k < i; k++) {
    h ^= buf[k];
    h = Math.imul(h, 16777619);
  }
  let p = (h >>> 0) & mask;
  for (;;) {
    const slotLen = lens[p];
    if (slotLen === 0) {
      offs[p] = start;
      lens[p] = len;
      cnts[p] = 1;
      used += 1;
      if (used * 2 > cap) grow();
      break;
    }
    if (slotLen === len && sameWord(offs[p], slotLen, start, len)) {
      cnts[p] += 1;
      break;
    }
    p = (p + 1) & mask;
  }
}

// --- the best ten: count high first, then word ascending, byte by byte ---------
const bestOff = new Uint32Array(10);
const bestLen = new Uint32Array(10);
const bestCnt = new Uint32Array(10);
let bestN = 0;

function cmpWord(aOff, aLen, bOff, bLen) {
  const m = aLen < bLen ? aLen : bLen;
  for (let i = 0; i < m; i++) {
    const d = buf[aOff + i] - buf[bOff + i];
    if (d !== 0) return d;
  }
  return aLen - bLen;
}

function beatsTenth(off, len, cnt) {
  if (bestN < 10) return true;
  const k = 9;
  if (cnt !== bestCnt[k]) return cnt > bestCnt[k];
  return cmpWord(off, len, bestOff[k], bestLen[k]) < 0;
}

for (let s = 0; s <= mask; s++) {
  const len = lens[s];
  if (len === 0) continue;
  const off = offs[s];
  const cnt = cnts[s];
  if (!beatsTenth(off, len, cnt)) continue;
  let pos = bestN < 10 ? bestN : 9;
  while (pos > 0) {
    const q = pos - 1;
    const qCnt = bestCnt[q];
    const ok = qCnt > cnt || (qCnt === cnt && cmpWord(bestOff[q], bestLen[q], off, len) <= 0);
    if (ok) break;
    bestOff[pos] = bestOff[q];
    bestLen[pos] = bestLen[q];
    bestCnt[pos] = bestCnt[q];
    pos = q;
  }
  bestOff[pos] = off;
  bestLen[pos] = len;
  bestCnt[pos] = cnt;
  if (bestN < 10) bestN += 1;
}

let out = '';
for (let k = 0; k < bestN; k++) {
  out += `${buf.toString('latin1', bestOff[k], bestOff[k] + bestLen[k])} ${bestCnt[k]}\n`;
}
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, `${id}.out`), out);
