(() => {
  document.querySelector('button').onclick = () => location.reload();
  async function check(id, read, describe) {
    const out = document.getElementById(id);
    const start = performance.now();
    try {
      const result = await read();
      if (result != null) {
        out.textContent = describe(result) + ' · ' + Math.round(performance.now() - start) + ' мс';
        out.className = 'ok';
        return result;
      }
    } catch { /* The same timeout, CORS and validation limits apply as in the catalog. */ }
    out.textContent = 'Нет ответа с данными · резервный режим';
  }
  void check('averages', () => AbobaHome.snapshot('./rating-aggregates.snapshot.json'),
    data => 'Получены с VPS для ' + data.rows.length + ' треков');
  void check('catalog', () => AbobaHome.snapshot('./catalog.snapshot.json'),
    data => 'Получено с VPS · ' + data.rows.length + ' треков').then(data => {
    if (!data) {
      document.getElementById('votes').textContent = 'Проверка пропущена без каталога';
      return;
    }
    void check('votes', () => AbobaHome.votes(data.rows[0].id), () => 'Сервер ответил по первой карточке');
  });
})();
