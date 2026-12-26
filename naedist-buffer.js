// The transport is deliberately limited to direct HTTPS WebM files from the
// two catalog hosts. No proxy, persistent media cache or background prefetch.
const MB = 1024 * 1024;
const MAX_SIZE = 128 * MB;
const TIMEOUT = 'Сервер долго не отвечает.';

export function isNaedist(link) {
  try {
    const url = new URL(link);
    return url.protocol === 'https:'
      && (url.origin === 'https://naedist.animemusicquiz.com' || url.origin === 'https://nawdist.animemusicquiz.com')
      && !url.username && !url.password && /\.webm$/i.test(url.pathname);
  } catch { return false; }
}

class InvalidVideo extends Error {}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, ms);
    function stop() { clearTimeout(timer); reject(signal.reason); }
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
  });
}

function positiveSize(value) {
  if (!value || !/^\d+$/.test(value)) return 0;
  const bytes = Number(value);
  if (!Number.isSafeInteger(bytes) || bytes > MAX_SIZE) throw new InvalidVideo('Видео слишком большое для буфера.');
  return bytes;
}

// Abort only this attempt if no more data arrives. The caller's signal cancels
// the whole operation, including the response body and the next retry.
async function request(fetcher, url, options, signal, timeoutMs, consume) {
  signal.throwIfAborted();
  const controller = new AbortController();
  const stop = () => controller.abort();
  let timer;
  const touch = () => { clearTimeout(timer); timer = setTimeout(stop, timeoutMs); };
  signal.addEventListener('abort', stop, { once: true });
  touch();
  try {
    const response = await fetcher(url, {
      mode: 'cors', credentials: 'omit', redirect: 'error', cache: 'no-store',
      ...options, signal: controller.signal
    });
    touch();
    const result = await consume(response, touch);
    if (controller.signal.aborted) throw Error(TIMEOUT);
    return result;
  } catch (error) {
    signal.throwIfAborted();
    if (controller.signal.aborted) throw Error(TIMEOUT);
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    stop();
  }
}

export async function bufferWebm(url, {
  signal, progress = () => {}, onPart, fetcher = fetch, fastStart = false,
  chunkSize = MB, timeoutMs = 12000, retryMs = 600, concurrency = 1
}) {
  if (!isNaedist(url)) throw new InvalidVideo('Неподдерживаемая ссылка.');
  const parts = [];
  let committed = 0, total = 0, validator = '';
  let width = Number.isInteger(concurrency) ? Math.min(4, Math.max(1, concurrency)) : 1;

  async function readPart(offset, end, signal) {
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      if (offset === committed) progress({ loaded: offset, total, attempt });
      try {
        return await request(fetcher, url, { headers: { Range: 'bytes=' + offset + '-' + end } },
          signal, timeoutMs, async (response, touch) => {
            const { status, headers } = response;
            if (status === 416 && offset && !total) {
              const length = /^bytes \*\/(\d+)$/i.exec(headers.get('Content-Range') || '');
              if (!length || Number(length[1]) === offset) return null;
            }
            if (status === 429 || status === 503) {
              width = 1;
              // Defer speculative retries until all earlier ranges are consumed.
              if (offset !== committed) return { serial: true, delay: retryMs };
            }
            if (status === 408 || status === 429 || status >= 500) throw Error('Сервер временно недоступен.');
            if (status !== 206 && status !== 200) throw new InvalidVideo('Сервер не отдал видео (HTTP ' + status + ').');
            const type = (headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
            if (type && !['video/webm', 'application/octet-stream', 'binary/octet-stream'].includes(type)) {
              throw new InvalidVideo('По ссылке нет видео WebM.');
            }
            const tag = headers.get('ETag') || headers.get('Last-Modified');
            if (tag && validator && validator !== tag) throw new InvalidVideo('Видео изменилось. Запусти его заново.');
            if (tag) validator = tag;

            // A 200 response replaces all prior pieces if the server ignores Range.
            const whole = status === 200;
            // Never download several full copies if Range suddenly stops working.
            if (whole && offset !== committed) return { serial: true };
            const size = positiveSize(headers.get('Content-Length'));
            let expected = size;
            let fileSize = whole ? size || total : total;
            const range = headers.get('Content-Range');
            if (!whole && range) {
              const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(range);
              if (!match || Number(match[1]) !== offset || Number(match[2]) < offset || Number(match[2]) > end) {
                throw new InvalidVideo('Сервер вернул другую часть видео.');
              }
              expected = Number(match[2]) - offset + 1;
              fileSize = positiveSize(match[3]) || total;
              if (Number(match[2]) < Math.min(end + 1, fileSize || MAX_SIZE) - 1) width = 1;
              if (size && expected !== size) throw Error('Часть видео загружена не полностью.');
            }
            if (total && fileSize !== total) throw new InvalidVideo('Размер видео изменился.');
            const base = whole ? 0 : offset;
            const limit = whole ? fileSize || MAX_SIZE : Math.min(end + 1, fileSize || MAX_SIZE) - offset;
            if (expected > limit || limit <= 0) throw new InvalidVideo('Неверный размер части видео.');
            if (!response.body) throw Error('Пустой ответ.');
            const reader = response.body.getReader();
            const chunks = [];
            let received = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!value.byteLength) continue;
              touch();
              received += value.byteLength;
              if (received > limit) throw new InvalidVideo('Превышен размер буфера.');
              chunks.push(value);
              if (offset === committed) progress({ loaded: base + received, total: fileSize, attempt });
            }
            if (!received || (expected && received !== expected) || (whole && fileSize && received !== fileSize)) {
              throw Error('Соединение прервалось.');
            }
            const blob = new Blob(chunks);
            if (!base) {
              const magic = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
              if (![0x1a, 0x45, 0xdf, 0xa3].every((v, i) => magic[i] === v)) {
                throw new InvalidVideo('Не удалось распознать WebM.');
              }
            }
            return { blob, whole, fileSize };
          });
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof InvalidVideo || attempt === 2) throw error;
        await wait(retryMs * (2 ** attempt), signal);
      }
    }
  }

  // Bounded sliding window. The first request runs alone to discover size
  // and deliver the first frame. Unknown-length responses stay sequential.
  const queue = [];
  let next = 0, batch = new AbortController();
  const cancel = () => batch.abort(signal.reason);
  function resetQueue() {
    batch.abort();
    queue.length = 0;
    batch = new AbortController();
  }
  signal.addEventListener('abort', cancel, { once: true });
  try {
    while (!total || committed < total) {
      signal.throwIfAborted();
      while (queue.length < (total ? width : 1) && (!total || next < total)) {
        const span = fastStart && next < MB ? Math.min(chunkSize, MB / 4) : chunkSize;
        const end = Math.min(next + span, total || MAX_SIZE) - 1;
        if (next > end) throw new InvalidVideo('Видео слишком большое для буфера.');
        // Settle failures immediately even if an earlier range is still pending.
        const result = readPart(next, end, batch.signal).then(part => ({ part }), error => ({ error }));
        queue.push({ offset: next, end, span, result });
        next = end + 1;
      }
      const { offset, end, span, result } = queue.shift();
      const outcome = await result;
      signal.throwIfAborted();
      if ('error' in outcome) throw outcome.error;
      const part = outcome.part;
      if (part?.serial) {
        resetQueue();
        width = 1;
        next = committed;
        if (part.delay) await wait(part.delay, signal);
        continue;
      }
      if (!part) break;
      if (part.whole) {
        if (onPart) await onPart(part.blob, { offset: 0, whole: true });
        signal.throwIfAborted();
        return new Blob([part.blob], { type: 'video/webm' });
      }
      // A server can cap the returned range. Discard lookahead and resume at
      // the actual boundary rather than skipping the missing bytes.
      if (total && offset + part.blob.size !== end + 1) {
        resetQueue();
        width = 1;
        next = offset + part.blob.size;
      }
      if (onPart) await onPart(part.blob, { offset, whole: false });
      signal.throwIfAborted();
      total = part.fileSize;
      if (!offset && !total) {
        // CORS may hide Content-Range. A 206 Content-Length is only the piece
        // length. A separate plain HEAD can provide the full length instead.
        const size = await request(fetcher, url, { method: 'HEAD' }, signal, Math.min(3500, timeoutMs),
          async response => response.status === 200 ? response.headers.get('Content-Length') : null
        ).catch(() => null);
        signal.throwIfAborted();
        total = positiveSize(size);
        if (total && total < part.blob.size) throw new InvalidVideo('Неверный размер видео.');
      }
      parts.push(part.blob);
      committed += part.blob.size;
      if (concurrency > 1) progress({ loaded: committed, total, attempt: 0 });
      if (!total && part.blob.size < span) break;
      if (!queue.length) next = committed;
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    batch.abort();
  }
  signal.throwIfAborted();
  if (!committed || (total && committed !== total)) throw Error('Видео загружено не полностью.');
  return new Blob(parts, { type: 'video/webm' });
}
