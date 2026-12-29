(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('abobaCheck') !== '1') return;
  const panel = document.createElement('aside');
  panel.style.cssText = 'position:fixed;z-index:2147483647;inset:auto 10px 12px auto;max-width:min(420px,90vw);border:1px solid #c9a8ff;border-radius:12px;padding:10px 13px;background:#1a102a;color:white;font:14px/1.5 system-ui;box-shadow:0 6px 24px #0006';
  const label = document.createElement('strong');
  label.textContent = 'АБОБА · Проверка v11';
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  const close = document.createElement('button');
  close.textContent = '×';
  close.setAttribute('aria-label', 'Закрыть проверку');
  close.style.cssText = 'float:right;background:none;border:0;color:white;font-size:18px;cursor:pointer;margin-left:12px';
  close.onclick = () => panel.remove();
  panel.append(close, label, status);
  document.body.append(panel);
  const report = window.AbobaVideoCheck = message => { status.textContent = message; };
  const initial = () => window.AbobaPlayer ? 'Плеер загружен · Нажмите на обложку' : 'Модуль плеера не загрузился';
  report(initial());
  window.addEventListener('load', () => {
    if (status.textContent === 'Модуль плеера не загрузился') report(initial());
  }, { once: true });
  const files = new Map([
    ['0roTmAXKbl3gzxrpzHnZ','wt22wg.webm'],
    ['038Zvyc24D6ZrIJ0y2d1','lakm1x.webm'],
    ['11vPZ96mENNuKRuAnO4l','g43wvc.webm']
  ]);
  const file = files.get(params.get('abobaTrack'));
  if (!file) return;
  const test = document.createElement('button');
  test.textContent = 'Проверить привязку на VPS';
  test.style.cssText = 'background:#473359;color:white;border:0;border-radius:7px;padding:6px;margin-top:5px;cursor:pointer';
  const result = document.createElement('div');
  panel.append(test, result);
  test.onclick = async () => {
    test.disabled = true;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 8000);
    const start = performance.now();
    result.textContent = 'Проверяем…';
    try {
      const response = await (globalThis.AbobaFetch||fetch)('https://ordennom.ru/aboba-video?source=' + file,
        {signal:abort.signal, cache:'no-store', credentials:'omit', redirect:'error'});
      const ms = Math.round(performance.now()-start);
      const data = response.status === 200 ? await response.json() : null;
      const found = data && new URL(data.url).origin === 'https://s3.twcstorage.ru';
      const route = /^[a-f0-9]{48}$/.test(data?.relay) ? ' · Резерв VPS включён' : ' · Без резерва VPS';
      result.textContent = (found ? 'Ссылка S3 получена' + (window.AbobaUsingBackup?.() ? ' через Cloudflare' : ' через VPS') + route : response.status === 204 ? 'Привязки нет' : 'HTTP ' + response.status) + ' · ' + ms + ' мс';
    } catch {
      result.textContent = abort.signal.aborted ? 'VPS не ответил за 8 с' : 'Нет доступа к VPS или ответ некорректен';
    } finally { clearTimeout(timeout); test.disabled = false; }
  };
})();
