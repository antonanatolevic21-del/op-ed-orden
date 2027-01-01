import { animeLinks, refsFor, linksReady } from './anime-links.js?v=3';

const baseTitle = title => title.trim().replace(/\s+[-–—]\s+(?:(?:специальный|BD|DVD|альтернативный|особый|дополнительный|новый|второй) )?(?:эндинг|опенинг|версия|эпизод|японская версия).*$/iu, '')
  .replace(/\s*(?:[-–—:]\s*)?(?:\bOP|\bED|опенинг|эндинг)\s*#?\d*$/iu, '').trim();
const key = s => s.toLowerCase().replaceAll('ё', 'е').replace(/[^a-zа-я0-9]/gu, '');
const latin = s => /[a-z]/i.test(s) && !/[а-яё]/iu.test(s);
let table;
async function localRows() {
  table ??= fetch('./anime-names.json?v=1').then(r => r.json()).catch(() => { table = null; return []; });
  return table;
}

export function exact(rows, name, year) {
  const q = key(name);
  if (!q) return null;
  const found = rows.filter(([, , names]) => names.some(s => key(s) === q));
  const dated = year ? found.filter(([, years]) => years.includes(year)) : found;
  return dated.length === 1 ? dated[0] : null;
}

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(4500) });
  if (!response.ok) throw Error('Lookup failed');
  return response.json();
}

async function byEnglish(name, year) {
  const query = 'query($q:String!){Page(perPage:12){media(search:$q,type:ANIME){id idMal seasonYear title{english romaji} synonyms}}}';
  const result = await request('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { q: name } })
  });
  const rows = result.data.Page.media.map(r => [[r.idMal || 0, r.id, 0, 0], [r.seasonYear],
    [r.title.english, r.title.romaji, ...r.synonyms].filter(Boolean)]);
  return exact(rows, name, year);
}

async function byMal(name, year) {
  const result = await request('https://api.jikan.moe/v4/anime?limit=12&q=' + encodeURIComponent(name));
  return exact(result.data.map(r => [[r.mal_id, 0, 0, 0], [r.year || r.aired?.prop?.from?.year],
    r.titles.map(t => t.title).filter(Boolean)]), name, year);
}

async function shiki(name, year) {
  const result = await request('https://shikimori.one/api/animes?limit=12&search=' + encodeURIComponent(name));
  const rows = result.map(r => [[r.id, 0, 0, r.id], [Number(r.aired_on?.slice(0, 4))], [r.name, r.russian].filter(Boolean)]);
  return exact(rows, name, year);
}

async function resolve(names, year, full = false) {
  const rows = await localRows();
  const en = names.find(latin);
  for (const name of names) {
    const row = exact(rows, name, year);
    if (row && (!full || (row[0][0] && row[0][1] && row[0][3]))) return row;
  }
  if (!names.length) return null;
  const name = en || names[0];
  if (key(name).length < 2) return null;
  const [ani, mal, ru] = await Promise.all([
    ...(en ? [byEnglish(en, year).catch(() => null), byMal(en, year).catch(() => null)] : [null, null]),
    shiki(name, year).catch(() => null)
  ]);
  if (new Set([ani, mal, ru].map(r => r?.[0][0]).filter(Boolean)).size > 1) return null;
  const match = ani || mal || ru;
  if (!match) return null;
  const ids = match[0];
  if (!en && ru) {
    const other = await byEnglish(ru[2][0], year).catch(() => null);
    if (other?.[0][0] === ids[0]) ids[1] = other[0][1];
  }
  if (ids[0] && ids[0] === ru?.[0][0]) ids[3] = ids[0];
  return match;
}

export function attachMatcher() {
  const field = id => document.getElementById('oc-add-' + id);
  const title = field('title'), alt = field('alt-titles'), year = field('year');
  const status = field('match'), skip = field('no-match');
  let timer, last, pending;
  function refresh() {
    clearTimeout(timer);
    const names = [title.value, ...alt.value.split(/\n|;| \/ /)].map(baseTitle).filter(Boolean)
      .sort((a, b) => Number(latin(b)) - Number(latin(a)));
    const y = Number(year.value);
    const token = JSON.stringify([names, y, skip.checked]);
    if (last === token) return pending;
    last = token;
    if (skip.checked || !names.length) {
      status.textContent = skip.checked ? 'Без ссылок' : 'Можно указать английское название или ромадзи в альтернативных названиях.';
      return pending = Promise.resolve(null);
    }
    status.textContent = 'Ищу страницы аниме…';
    pending = resolve(names, y).catch(() => null).then(row => {
      if (token !== last) return null;
      status.textContent = row ? row[2][0] + ' ' : 'Нет точного совпадения. Можно сохранить без ссылок.';
      if (row) status.insertAdjacentHTML('beforeend', animeLinks({ animeRefs: row[0] }));
      return row?.[0] || null;
    });
    return pending;
  }
  for (const el of [title, alt, year, skip]) el.addEventListener('input', () => {
    clearTimeout(timer);
    last = null;
    status.textContent = '';
    timer = setTimeout(refresh, 700);
  });
  return async () => {
    const current = refresh();
    const ids = await current;
    if (pending !== current || !last) throw Error('Название или настройки ссылок изменились. Проверь их и повтори добавление.');
    return ids;
  };
}

const sites = [0, 1, 3];
const validId = n => Number.isSafeInteger(n) && n > 0;
export function mergeRefs(old, found) {
  if (!found || sites.some(i => validId(old[i]) && validId(found[i]) && old[i] !== found[i])) return null;
  if (sites.some(i => validId(old[i])) && !sites.some(i => validId(old[i]) && old[i] === found[i])) return null;
  if (!sites.some(i => !validId(old[i]) && validId(found[i]))) return null;
  return [0, 1, 2, 3].map(i => validId(old[i]) ? old[i] : validId(found[i]) ? found[i] : 0);
}

export async function repairTrack(entry, save) {
  const old = refsFor(entry);
  if (entry.skipAnimeMatch || !entry.year || sites.every(i => validId(old[i]))) return;
  const names = [entry.title, ...(entry.alternativeTitles || [])].map(baseTitle).filter(Boolean);
  if (!names.length) return;
  const match = await resolve(names, entry.year, true);
  const refs = mergeRefs(old, match?.[0]);
  if (refs && await save(entry, refs)) entry.animeRefs = refs;
}

export function startLinkRepair(getEntries, save) {
  const key = 'oped.linkRetries.v1';
  let retry = {};
  try { retry = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  async function step() {
    if (!navigator.onLine || !getEntries().length || !await linksReady) return;
    try { Object.assign(retry, JSON.parse(localStorage.getItem(key)) || {}); } catch {}
    const now = Date.now();
    const entry = getEntries().slice().reverse().find(e => {
      if (!e.year || e.skipAnimeMatch || retry[e.id] > now) return false;
      const ids = refsFor(e);
      return sites.some(i => !validId(ids[i]));
    });
    if (!entry) return;
    retry[entry.id] = now + 86400000;
    try { await repairTrack(entry, save); }
    catch { retry[entry.id] = now + 3600000; }
    try { localStorage.setItem(key, JSON.stringify(retry)); } catch {}
  }
  async function tick() {
    try {
      if (navigator.locks) await navigator.locks.request(key, { ifAvailable: true }, lock => lock && step());
      else await step();
    } finally { setTimeout(tick, 12000); }
  }
  setTimeout(tick, 5000);
}
