import { weekInfo, lineup, difficulty } from '../weekly-quiz.js';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const previewFields = [
  'id', 'type', 'title', 'animeRefs', 'quizDifficulty', 'year', 'season', 'studios', 'directors', 'performers',
  'franchises', 'image', 'fallbackImage', 'coverPositionY', 'isChinese', 'isMovie',
  'isShortened', 'ratingAggregateVersion', 'ratingCount', 'ratingSum', 'ratingAverage',
  'createdAt', 'updatedAt'
];
const sortTitle = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

function timestamp(value) {
  if (!value) return 0;
  if (Number.isFinite(value.milliseconds)) return value.milliseconds;
  if (Number.isFinite(value.seconds)) return value.seconds * 1000;
  return Date.parse(value) || 0;
}

export function catalogPreview(rows, generatedAt) {
  // Save enough recent tracks for the default first page even when some
  // entries are hidden by the content switches.
  const sorted = rows.map((row, index) => ({ row, timestamp: timestamp(row.createdAt || row.updatedAt) || index }));
  sorted.sort((a, b) => b.timestamp - a.timestamp
    || sortTitle.compare(b.row.title || '', a.row.title || '')
    || Number(b.row.type === 'OP') - Number(a.row.type === 'OP'));
  return {
    version: 1,
    generatedAt,
    rows: sorted.slice(0, 120).map(({ row, timestamp }) => ({
      ...Object.fromEntries(previewFields.filter(field => row[field] !== undefined).map(field => [field, row[field]])),
      // Use the precomputed order on every client regardless of timestamp storage format.
      createdAt: { milliseconds: timestamp }
    }))
  };
}

export async function writeCatalogPreview(rows, generatedAt) {
  const path = new URL('../catalog-preview.snapshot.json', import.meta.url);
  const previous = await readFile(path, 'utf8').then(JSON.parse).catch(() => ({}));
  const preview = catalogPreview(rows, generatedAt);
  preview.quizzes = await weeklySets(rows, previous.quizzes);
  await writeFile(path, JSON.stringify(preview) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const snapshot = JSON.parse(await readFile(new URL('../catalog.snapshot.json', import.meta.url), 'utf8'));
  await writeCatalogPreview(snapshot.rows, snapshot.generatedAt);
}

// Keep this week's roster stable during daily catalog refreshes. Prepare next Monday too.
export async function weeklySets(rows, previous = {}, now = Date.now()) {
  const read = name => readFile(new URL('../' + name, import.meta.url), 'utf8').then(JSON.parse);
  const links = await read('anime-ids.json');
  const averages = await read('rating-aggregates.snapshot.json');
  const votes = new Map(averages.rows.map(([id, count]) => [id, count]));
  const empty = new Map();
  const level = row => difficulty(row, links[row.id]?.[2], votes.get(row.id), empty);
  const playable = rows.filter(row => /\.(webm|mp4|ogg|ogv)(?:[?#]|$)|youtu\.be\/|youtube\.com\//i.test(row.link || ''));
  const sets = {};
  for (const date of [now, now + 7 * 86400000]) {
    const week = weekInfo(date);
    for (const type of ['OP', 'ED']) {
      const key = week.key + '-' + type;
      sets[key] = previous[key]?.length >= 30 ? previous[key] : lineup(playable, type, week, level);
    }
  }
  return sets;
}
