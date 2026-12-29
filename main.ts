import fs from 'node:fs';

const inputDir = '/input';
const outputDir = '/output';
fs.mkdirSync(outputDir, { recursive: true });

const files = fs.readdirSync(inputDir);
let id = '';
for (let k = 0; k < files.length; k++) {
  const f = files[k];
  if (f.endsWith('.in')) { id = f.slice(0, -3); break; }
}

const buf = fs.readFileSync(inputDir + '/' + id + '.in');
const len = buf.length;

let cap = 64;
let estimatedLines = Math.max(64, (len >> 3) + 64);
if (estimatedLines > 2097152) estimatedLines = 2097152;
while (cap < estimatedLines * 2) cap <<= 1;
let mask = cap - 1;

// slotIdx is 1-based index into kept spans; 0 means empty.
let slotIdx = new Int32Array(cap);
let slotHashLo = new Int32Array(cap);
let slotHashHi = new Int32Array(cap);

let kept = new Int32Array(Math.max(256, estimatedLines * 2));
let keptCount = 0;

function rehash() {
  const oldIdx = slotIdx, oldLo = slotHashLo, oldHi = slotHashHi;
  const oldCap = cap;
  cap <<= 1;
  mask = cap - 1;
  slotIdx = new Int32Array(cap);
  slotHashLo = new Int32Array(cap);
  slotHashHi = new Int32Array(cap);
  for (let i = 0; i < oldCap; i++) {
    const si = oldIdx[i];
    if (si === 0) continue;
    const lo = oldLo[i], hi = oldHi[i];
    let idx = lo & mask;
    while (slotIdx[idx] !== 0) idx = (idx + 1) & mask;
    slotIdx[idx] = si;
    slotHashLo[idx] = lo;
    slotHashHi[idx] = hi;
  }
}

function growKept() {
  const n = new Int32Array(kept.length * 2);
  n.set(kept);
  kept = n;
}

function processLine(s, e) {
  let lo = 0x811c9dc5;
  let hi = 0x9e3779b9;
  let i = s;

  for (; i + 4 <= e; i += 4) {
    const w = buf[i] | (buf[i + 1] << 8) | (buf[i + 2] << 16) | (buf[i + 3] << 24);
    lo = Math.imul(lo ^ w, 0x01000193);
    hi = Math.imul(hi ^ (w + 0x9e3779b9), 0x85ebca6b);
  }

  const rem = e - i;
  if (rem > 0) {
    let tail = buf[i];
    if (rem > 1) tail |= buf[i + 1] << 8;
    if (rem > 2) tail |= buf[i + 2] << 16;
    lo = Math.imul(lo ^ tail, 0x01000193);
    hi = Math.imul(hi ^ (tail + 0x9e3779b9), 0x85ebca6b);
  }

  const l = e - s;
  lo = Math.imul(lo ^ l, 0x01000193);
  hi = Math.imul(hi ^ l, 0x85ebca6b);

  let idx = lo & mask;
  while (true) {
    const si = slotIdx[idx];
    if (si === 0) {
      if (keptCount * 2 + 2 > kept.length) growKept();
      kept[keptCount * 2] = s;
      kept[keptCount * 2 + 1] = e;
      keptCount++;
      slotIdx[idx] = keptCount;
      slotHashLo[idx] = lo;
      slotHashHi[idx] = hi;
      if (keptCount * 2 >= cap) rehash();
      return;
    }
    if (slotHashLo[idx] === lo && slotHashHi[idx] === hi) {
      const p = (si - 1) * 2;
      const ss = kept[p], se = kept[p + 1];
      if (se - ss === l) {
        let eq = true;
        for (let j = 0; j < l; j++) {
          if (buf[s + j] !== buf[ss + j]) { eq = false; break; }
        }
        if (eq) return;
      }
    }
    idx = (idx + 1) & mask;
  }
}

if (len > 0) {
  let end = len - 1;
  if (buf[end] === 0x0a) end--;
  let i = end;
  let lineEnd = end + 1;
  for (; i >= 0; i--) {
    if (buf[i] === 0x0a) {
      processLine(i + 1, lineEnd);
      lineEnd = i;
    }
  }
  processLine(0, lineEnd);
}

let outLen = 0;
for (let k = 0; k < keptCount * 2; k += 2) {
  outLen += kept[k + 1] - kept[k] + 1;
}
const out = Buffer.allocUnsafe(outLen);
let pos = 0;
for (let k = keptCount - 1; k >= 0; k--) {
  const s = kept[k * 2], e = kept[k * 2 + 1];
  buf.copy(out, pos, s, e);
  pos += e - s;
  out[pos++] = 0x0a;
}
fs.writeFileSync(outputDir + '/' + id + '.out', out);
