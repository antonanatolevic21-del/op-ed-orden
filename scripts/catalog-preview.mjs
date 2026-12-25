import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const previewFields = [
  'id', 'type', 'title', 'year', 'season', 'studios', 'directors', 'performers',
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
  await writeFile(path, JSON.stringify(catalogPreview(rows, generatedAt)) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const snapshot = JSON.parse(await readFile(new URL('../catalog.snapshot.json', import.meta.url), 'utf8'));
  await writeCatalogPreview(snapshot.rows, snapshot.generatedAt);
}
