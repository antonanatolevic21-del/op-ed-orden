import { clusterReader } from './webm-clusters.js?v=2';

// WebM CodecID values are ASCII in the track headers before the first Cluster.
// For unrecognized tracks, use the completed Blob instead of guessing a codec.
export function webmType(bytes) {
  const header = new TextDecoder('latin1').decode(bytes.subarray(0, 65536)).split('\x1f\x43\xb6\x75', 1)[0];
  const video = header.includes('V_VP9') ? 'vp9' : header.includes('V_VP8') ? 'vp8' : '';
  if (!video) return '';
  const audio = header.includes('A_OPUS') ? ',opus' : header.includes('A_VORBIS') ? ',vorbis' : '';
  return 'video/webm; codecs="' + video + audio + '"';
}

function until(target, event, signal, start) {
  return new Promise((resolve, reject) => {
    const done = () => finish(true);
    const failed = () => finish(false);
    const timer = setTimeout(failed, 4500);
    function finish(ok) {
      clearTimeout(timer);
      target.removeEventListener(event, done);
      target.removeEventListener('error', failed);
      target.removeEventListener('abort', failed);
      signal.removeEventListener('abort', failed);
      if (ok) resolve();
      else reject(new Error('WebM stream unavailable'));
    }
    target.addEventListener(event, done);
    target.addEventListener('error', failed);
    target.addEventListener('abort', failed);
    signal.addEventListener('abort', failed, { once: true });
    if (signal.aborted) return failed();
    try { start?.(); } catch { failed(); }
  });
}

// The consumer owns this MediaSource only. Closing it must not discard the
// in-flight HTTP request or the parts already assembled by bufferWebm.
export function createStream() {
  const media = new MediaSource();
  const controller = new AbortController();
  const { signal } = controller;
  let buffer, reader;
  return {
    media,
    async append(blob) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      signal.throwIfAborted();
      if (!buffer) {
        const mime = webmType(bytes);
        if (!mime || !MediaSource.isTypeSupported(mime)) throw new Error('Unsupported tracks');
        if (media.readyState === 'closed') await until(media, 'sourceopen', signal);
        buffer = media.addSourceBuffer(mime);
        if (mime.includes(',')) reader = clusterReader();
      }
      const data = reader ? reader.push(bytes) : bytes;
      if (data.length) await until(buffer, 'updateend', signal, () => buffer.appendBuffer(data));
    },
    finish() {
      reader?.finish();
      if (!buffer || media.readyState !== 'open' || !buffer.buffered.length) throw new Error('No frames');
      media.endOfStream();
    },
    close() {
      controller.abort();
      if (buffer?.updating && media.readyState === 'open') {
        try { buffer.abort(); } catch { /* detached */ }
      }
    }
  };
}

// Seconds of continuous media at the playhead. A later range after a seek
// cannot cover a gap in playback.
export function aheadAt(ranges, at) {
  for (let i = 0; i < ranges.length; ++i) {
    if (ranges.start(i) <= at + 0.05 && ranges.end(i) >= at) return ranges.end(i) - at;
  }
  return 0;
}

// Estimate how much of the remaining video the connection cannot deliver
// during playback. Include a margin for variable bitrate and range latency.
export function reserveSeconds({ duration, at, rate, elapsed, delivered, stalls }) {
  const remaining = Number.isFinite(duration) && duration > at ? duration - at : Infinity;
  if (!stalls) return 0;
  const floor = rate * (stalls === 1 ? 9 : 16);
  if (!Number.isFinite(remaining) || !elapsed || !delivered) return Math.min(remaining, floor);
  const supply = delivered / elapsed;
  const deficit = remaining * (1 - 0.9 * supply / rate);
  return Math.min(remaining, Math.max(floor, deficit + 3 * rate));
}
