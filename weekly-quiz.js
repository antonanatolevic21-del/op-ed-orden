export const levels = ['Очень просто', 'Просто', 'Средне', 'Сложно', 'Очень сложно'];
const day = 86400000;

export function weekInfo(now = Date.now()) {
  const local = new Date(now + 3 * 3600000);
  const monday = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(),
    local.getUTCDate() - (local.getUTCDay() + 6) % 7));
  const key = monday.toISOString().slice(0, 10);
  // A set stays fixed until Monday, even when the 15th falls midweek.
  const year = monday.getUTCFullYear();
  const quarter = [1, 4, 7, 10].filter(month => monday.getTime() >= Date.UTC(year, month, 15)).length - 1;
  const format = date => date.toLocaleDateString('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  return { key, dates: format(monday) + ' – ' + format(new Date(+monday + 6 * day)),
    season: ['winter', 'spring', 'summer', 'fall'].at(quarter), year: quarter < 0 ? year - 1 : year };
}

export function fraction(key) {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  return ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
}

export function statistics(profiles, beforeWeek = '') {
  const totals = new Map();
  for (const profile of profiles) {
    for (const [key, round] of Object.entries(profile.weeklyQuiz || {})) {
      if (beforeWeek && key.slice(0, 10) >= beforeWeek) continue;
      if (!Array.isArray(round.ids) || round.ids.length !== 30 || !/^[01]{30}$/.test(round.hits)) continue;
      round.ids.forEach((id, i) => {
        const row = totals.get(id) || { hits: 0, count: 0 };
        row.count++;
        row.hits += Number(round.hits[i]);
        totals.set(id, row);
      });
    }
  }
  return totals;
}

export function difficulty(entry, rank, votes, totals) {
  rank = entry.animeRefs?.[2] || rank;
  const initial = [1, 2, 3, 4, 5].includes(entry.quizDifficulty) ? entry.quizDifficulty
    : rank ? (rank <= 100 ? 1 : rank <= 450 ? 2 : rank <= 1200 ? 3 : 4)
    : votes >= 5 ? 2 : votes >= 3 ? 3 : votes ? 4 : 5;
  const row = totals.get(entry.id);
  if (!row) return initial;
  // Three virtual answers keep the first player from determining the entire level.
  const rate = (row.hits + 3 * (1.1 - initial * .2)) / (row.count + 3);
  return rate >= .8 ? 1 : rate >= .6 ? 2 : rate >= .4 ? 3 : rate >= .2 ? 4 : 5;
}

export function lineup(rows, type, week, level) {
  const pool = rows.filter(row => row.type === type && row.link)
    .map(row => ({ row, level: level(row), order: fraction(week.key + type + row.id) }))
    .sort((a, b) => a.order - b.order || a.row.id.localeCompare(b.row.id));
  const selected = [], used = new Set();
  const take = (limit, candidates) => {
    for (let slot = 0; slot < limit; slot++) {
      const target = 1 + selected.length % 5;
      const available = item => !used.has(item.row.sameSongGroupId || item.row.id);
      const item = candidates.find(item => item.level === target && available(item)) || candidates.find(available);
      if (!item) break;
      selected.push(item.row.id);
      used.add(item.row.sameSongGroupId || item.row.id);
    }
  };
  take(12, pool.filter(({ row }) => Number(row.year) === week.year && row.season === week.season));
  take(30 - selected.length, pool.filter(({ row }) => Number(row.year) !== week.year || row.season !== week.season));
  take(90 - selected.length, pool);
  return selected.slice(0, 30).sort((a, b) => fraction(a + week.key) - fraction(b + week.key)).concat(selected.slice(30));
}
