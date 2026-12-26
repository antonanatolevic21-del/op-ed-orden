// Tuple: MAL, AniList, popularity, Shikimori. A MAL ID alone never implies Shikimori availability.
let directory = {};
export const linksReady = fetch('./anime-ids.json?v=2').then(response => {
  if (response.ok) return response.json();
}).then(rows => { directory = rows || {}; }).catch(() => {});

export function popularity(id) {
  return directory[id]?.[2] || 0;
}

export function animeLinks(entry) {
  const [mal, anilist, , shiki] = Array.isArray(entry.animeRefs) ? entry.animeRefs : directory[entry.id] || [];
  const sites = [
    ['shiki', 'Ш', 'Шикимори', shiki, 'https://shikimori.io/animes/'],
    ['mal', 'MAL', 'MyAnimeList', mal, 'https://myanimelist.net/anime/'],
    ['al', 'AL', 'AniList', anilist, 'https://anilist.co/anime/']
  ];
  const links = sites.filter(([, , , id]) => Number.isSafeInteger(id) && id > 0)
    .map(([key, short, name, id, base]) =>
      `<a class="anime-ref ref-${key}" href="${base}${id}" target="_blank" rel="noopener noreferrer" title="${name}" aria-label="${name}">${short}</a>`);
  return links.length ? '<span class="anime-links">' + links.join('') + '</span>' : '';
}
