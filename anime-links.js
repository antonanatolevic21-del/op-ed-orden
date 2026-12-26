// IDs matched by title and release year against Shikimori, AniList via Fribb/anime-lists.
let directory = {};
export const linksReady = fetch('./anime-ids.json?v=1').then(response => {
  if (response.ok) return response.json();
}).then(rows => { directory = rows || {}; }).catch(() => {});

export function popularity(id) {
  return directory[id]?.[2] || 0;
}

export function animeLinks(entry) {
  const [mal, anilist] = directory[entry.id] || [];
  const title = String(entry.title || entry.anime || '').replace(/\s*[-–—:]?\s*(?:опенинг|эндинг|\bOP|\bED)\s*#?\d*\s*$/iu, '');
  const query = encodeURIComponent(title.trim());
  const sites = [
    ['shiki', 'Ш', 'Шикимори', mal, 'https://shikimori.one/animes/', 'https://shikimori.one/animes?search='],
    ['mal', 'MAL', 'MyAnimeList', mal, 'https://myanimelist.net/anime/', 'https://myanimelist.net/anime.php?q='],
    ['al', 'AL', 'AniList', anilist, 'https://anilist.co/anime/', 'https://anilist.co/search/anime?search=']
  ];
  return '<span class="anime-links">' + sites.map(([key, short, name, id, base, search]) => {
    const direct = Number.isSafeInteger(id) && id > 0;
    const label = direct ? name : 'Искать на ' + name;
    return `<a class="anime-ref ref-${key}" href="${direct ? base + id : search + query}" target="_blank" rel="noopener noreferrer" title="${label}" aria-label="${label}">${short}${direct ? '' : '<sup>⌕</sup>'}</a>`;
  }).join('') + '</span>';
}
