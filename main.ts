// Pack5 Sprint — fastest top-10 word frequency.
//
// One pass over the raw bytes. A word of at most ten letters is packed
// exactly into a number while it is scanned (five bits per letter, values
// 1..26 in base 32, so the packing is one-to-one and the length is implied
// by its magnitude). Longer words keep that ten-letter pack as a quick
// filter and roll a multiply-xor hash over the remaining letters; on a
// table hit their bytes are compared in full, four at a time, so no two
// different words are ever merged by a hash alone.
//
// Counts live in a hand-rolled open-addressing table over typed arrays
// (linear probing, grown at three-quarter load). No string is allocated
// for any word in the text; only the final ten are turned into text.
const fs = require('node:fs');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const names = fs.readdirSync(inDir);
let name = names[0];
for (let k = 0; k < names.length; k++) {
  if (names[k].endsWith('.in')) { name = names[k]; break; }
}
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;

// Table capacity: enough slots for the distinct words a file this size can
// plausibly hold, capped so the typed arrays stay cache-friendly; the
// table grows if the load ever passes three quarters.
let cap = 1024;
while (cap < n / 8 && cap < 262144) cap <<= 1;
let mask = cap - 1;
let counts = new Int32Array(cap);   // 0 marks an empty slot
let starts = new Int32Array(cap);   // byte offset of first occurrence
let lens = new Int32Array(cap);
let packs = new Float64Array(cap);  // exact pack of first <=10 letters
let hashes = new Uint32Array(cap);
let slots = new Int32Array(cap);    // occupied slot indices, for the finale
let distinct = 0;

function grow() {
  const oldCounts = counts, oldStarts = starts, oldLens = lens;
  const oldPacks = packs, oldHashes = hashes, oldCap = cap;
  cap <<= 1;
  mask = cap - 1;
  counts = new Int32Array(cap);
  starts = new Int32Array(cap);
  lens = new Int32Array(cap);
  packs = new Float64Array(cap);
  hashes = new Uint32Array(cap);
  slots = new Int32Array(cap);
  let used = 0;
  for (let s = 0; s < oldCap; s++) {
    const c = oldCounts[s];
    if (c === 0) continue;
    let idx = oldHashes[s] & mask;
    while (counts[idx] !== 0) idx = (idx + 1) & mask;
    counts[idx] = c;
    starts[idx] = oldStarts[s];
    lens[idx] = oldLens[s];
    packs[idx] = oldPacks[s];
    hashes[idx] = oldHashes[s];
    slots[used++] = idx;
  }
}

// Full byte comparison for words longer than ten letters, a 32-bit chunk
// at a time; the final chunk is the word's last four bytes, so every byte
// is covered exactly when the length is a multiple of four and with a
// harmless overlap otherwise.
function sameLongWord(aStart, bStart, len) {
  let off = 0;
  const stop = len - 4;
  while (off < stop) {
    if (buf.readUInt32LE(aStart + off) !== buf.readUInt32LE(bStart + off)) return false;
    off += 4;
  }
  return buf.readUInt32LE(aStart + stop) === buf.readUInt32LE(bStart + stop);
}

let i = 0;
while (i < n) {
  let b = buf[i];
  if (b < 97 || b > 122) { i++; continue; }
  const start = i;
  let pack = 0;
  let len = 0;
  let h = 0;
  // First phase: up to ten letters, packed exactly. The loop condition
  // carries the length test so the per-letter body stays branch-light.
  while (i < n && len < 10) {
    b = buf[i];
    if (b < 97 || b > 122) break;
    i++;
    len++;
    pack = pack * 32 + (b - 96);
  }
  // Second phase, only for words that run past ten letters: seed the
  // rolling hash from the pack, then fold in each further letter.
  if (len === 10 && i < n && buf[i] >= 97 && buf[i] <= 122) {
    h = Math.imul((pack >>> 0) ^ Math.floor(pack / 4294967296), 2654435761);
    while (i < n) {
      b = buf[i];
      if (b < 97 || b > 122) break;
      i++;
      len++;
      h = Math.imul(h ^ b, 2654435761);
    }
  }

  let hash;
  if (len <= 10) {
    let x = Math.imul((pack >>> 0) ^ Math.floor(pack / 4294967296), 2654435761);
    x ^= x >>> 15;
    hash = x >>> 0;
  } else {
    let x = h ^ len;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x ^= x >>> 13;
    hash = x >>> 0;
  }

  let idx = hash & mask;
  for (;;) {
    const c = counts[idx];
    if (c === 0) {
      counts[idx] = 1;
      starts[idx] = start;
      lens[idx] = len;
      packs[idx] = pack;
      hashes[idx] = hash;
      slots[distinct++] = idx;
      if (distinct * 4 > cap * 3) grow();
      break;
    }
    if (packs[idx] === pack && lens[idx] === len &&
        (len <= 10 || sameLongWord(starts[idx], start, len))) {
      counts[idx] = c + 1;
      break;
    }
    idx = (idx + 1) & mask;
  }
}

// Lexicographic byte order: letter by letter, a word that begins another
// coming first. Returns true when word A sorts before word B.
function before(aStart, aLen, bStart, bLen) {
  const m = aLen < bLen ? aLen : bLen;
  for (let k = 0; k < m; k++) {
    const d = buf[aStart + k] - buf[bStart + k];
    if (d !== 0) return d < 0;
  }
  return aLen < bLen;
}

// Keep the best ten, sorted by count descending then word ascending. Once
// ten are held, most distinct words are turned away by a single count
// comparison against the current tenth place.
const topStart = new Int32Array(10);
const topLen = new Int32Array(10);
const topCount = new Int32Array(10);
let held = 0;
for (let s = 0; s < distinct; s++) {
  const idx = slots[s];
  const c = counts[idx];
  if (held === 10) {
    const worst = topCount[9];
    if (c < worst) continue;
    if (c === worst && !before(starts[idx], lens[idx], topStart[9], topLen[9])) continue;
  }
  let pos = held < 10 ? held : 9;
  while (pos > 0) {
    const pc = topCount[pos - 1];
    if (pc > c) break;
    if (pc === c && before(topStart[pos - 1], topLen[pos - 1], starts[idx], lens[idx])) break;
    topStart[pos] = topStart[pos - 1];
    topLen[pos] = topLen[pos - 1];
    topCount[pos] = pc;
    pos--;
  }
  topStart[pos] = starts[idx];
  topLen[pos] = lens[idx];
  topCount[pos] = c;
  if (held < 10) held++;
}

let out = '';
for (let k = 0; k < held; k++) {
  out += buf.toString('latin1', topStart[k], topStart[k] + topLen[k]) + ' ' + topCount[k] + '\n';
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), out);
