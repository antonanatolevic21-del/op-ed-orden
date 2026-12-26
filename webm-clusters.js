// Some WebM muxers interleave packets by presentation time after subtracting
// audio codec delay. MSE instead checks the raw timecodes inside each cluster.
// Keep the original file untouched. Reorder only complete, contiguous blocks
// across tracks for the MSE copy, preserving payloads and every timestamp.
const SEGMENT = 0x18538067, CLUSTER = 0x1f43b675;
const invalid = () => { throw new Error('Unsupported WebM structure'); };
function width(first) {
  if (!first) invalid();
  return Math.clz32(first) - 23;
}
function header(bytes, pos, limit) {
  if (pos >= limit) return null;
  const n = width(bytes[pos]);
  if (n > 4) invalid();
  if (pos + n >= limit) return null;
  let id = 0;
  for (let i = 0; i < n; i++) id = id * 256 + bytes[pos++];
  const m = width(bytes[pos]);
  if (pos + m > limit) return null;
  let size = bytes[pos++] & (255 >> m);
  for (let i = 1; i < m; i++) size = size * 256 + bytes[pos++];
  if (id !== SEGMENT && (!Number.isSafeInteger(size) || size === 2 ** (7 * m) - 1)) invalid();
  return { id, start: pos, end: pos + size };
}

function blockInfo(bytes, elem) {
  let { start, end, id } = elem;
  if (id === 0xa0) { // BlockGroup
    while (start < end) {
      const child = header(bytes, start, end);
      if (!child || child.end > end) invalid();
      if (child.id === 0xa1) return blockInfo(bytes, child);
      start = child.end;
    }
    invalid();
  }
  if (start >= end) invalid();
  const n = width(bytes[start]);
  if (n !== 1 || start + n + 3 > end) invalid();
  const raw = bytes[start + 1] * 256 + bytes[start + 2];
  return { track: bytes[start], time: raw >= 32768 ? raw - 65536 : raw };
}

function orderCluster(bytes, { start, end }) {
  const blocks = [], last = new Map();
  let reorder = false, previous = -Infinity;
  for (let p = start; p < end;) {
    const child = header(bytes, p, end);
    if (!child || child.end > end || child.id === 0xbf) invalid();
    if (child.id === 0xa3 || child.id === 0xa0) {
      const { track, time } = blockInfo(bytes, child);
      if (time < last.get(track)) invalid();
      if (blocks.length && blocks.at(-1).end !== p) invalid();
      if (time < previous) reorder = true;
      if (blocks.length >= 65536) invalid();
      blocks.push({ start: p, end: child.end, time });
      last.set(track, time);
      previous = time;
    }
    p = child.end;
  }
  if (!reorder) return;
  const origin = blocks[0].start, data = bytes.slice(origin, blocks.at(-1).end);
  blocks.sort((a, b) => a.time - b.time);
  let cursor = origin;
  for (const block of blocks) {
    bytes.set(data.subarray(block.start - origin, block.end - origin), cursor);
    cursor += block.end - block.start;
  }
}

// Range boundaries may split any EBML field. Retain at most one incomplete
// element between appends. Unsupported layouts use the complete-file decoder.
export function clusterReader() {
  let tail = new Uint8Array(0), segment = false;
  return {
    push(part) {
      const bytes = new Uint8Array(tail.length + part.length);
      bytes.set(tail);
      bytes.set(part, tail.length);
      let p = 0;
      while (p < bytes.length) {
        const elem = header(bytes, p, bytes.length);
        if (!elem) break;
        if (elem.id === SEGMENT) {
          if (segment) invalid();
          segment = true;
          p = elem.start;
          continue;
        }
        if (elem.end > bytes.length) break;
        if (elem.id === CLUSTER) orderCluster(bytes, elem);
        p = elem.end;
      }
      if (bytes.length - p > 8 * 1024 * 1024) invalid();
      tail = bytes.slice(p);
      return bytes.subarray(0, p);
    },
    finish() { if (tail.length || !segment) invalid(); }
  };
}
