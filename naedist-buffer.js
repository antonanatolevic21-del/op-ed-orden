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
  chunkSize = MB, timeoutMs = 12000, retryMs = 600
}) {
  if (!isNaedist(url)) throw new InvalidVideo('Неподдерживаемая ссылка.');
  const parts = [];
  let offset = 0, total = 0, validator = '';
  while (!total || offset < total) {
    // Feed the first MiB to the decoder incrementally, then use full ranges.
    const span = fastStart && offset < MB ? Math.min(chunkSize, MB / 4) : chunkSize;
    const end = Math.min(offset + span, total || MAX_SIZE) - 1;
    if (offset > end) throw new InvalidVideo('Видео слишком большое для буфера.');
    let part;
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      progress({ loaded: offset, total, attempt });
      try {
        part = await request(fetcher, url, { headers: { Range: 'bytes=' + offset + '-' + end } },
          signal, timeoutMs, async (response, touch) => {
            const { status, headers } = response;
            if (status === 416 && offset && !total) {
              const length = /^bytes \*\/(\d+)$/i.exec(headers.get('Content-Range') || '');
              if (!length || Number(length[1]) === offset) return null;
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
              progress({ loaded: base + received, total: fileSize, attempt });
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
        break;
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof InvalidVideo || attempt === 2) throw error;
        await wait(retryMs * (2 ** attempt), signal);
      }
    }

    signal.throwIfAborted();
    if (!part) break;
    if (part.whole) {
      if (onPart) await onPart(part.blob, { offset: 0, whole: true });
      signal.throwIfAborted();
      return new Blob([part.blob], { type: 'video/webm' });
    }
    // Only validated, complete pieces reach the decoder. Keep append failures
    // out of the network retry loop, and apply backpressure between requests.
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
    offset += part.blob.size;
    if (!total && part.blob.size < span) break;
  }
  signal.throwIfAborted();
  if (!offset || (total && offset !== total)) throw Error('Видео загружено не полностью.');
  return new Blob(parts, { type: 'video/webm' });
}
