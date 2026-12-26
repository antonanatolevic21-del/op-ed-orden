// The daily job publishes the same files as a full build. Never persist voter
// names, comments or individual votes alongside the shared aggregates.
import { readFile } from 'node:fs/promises';

const overlap = 120000;
export async function previousSnapshot(file, startedAt, maxDays) {
  const snapshot = JSON.parse(await readFile(file, 'utf8'));
  const lastFull = snapshot.lastFullRead || snapshot.generatedAt;
  const since = snapshot.catalogReadStartedAt || snapshot.ratingsReadStartedAt || snapshot.generatedAt;
  if (!Array.isArray(snapshot.rows) || !Number.isFinite(since) || !lastFull || since > startedAt)
    throw Error('Invalid snapshot baseline. Run a manual refresh.');
  return startedAt - lastFull > maxDays * 86400000 ? null : snapshot;
}

export function deltaSource(projectId, apiKey, decodeFields, request = fetch) {
  const root = 'https://firestore.googleapis.com/v1/projects/' + projectId + '/databases/(default)/documents';
  const suffix = '?key=' + encodeURIComponent(apiKey);
  const fields = list => ({ fields: list.map(fieldPath => ({ fieldPath })) });
  const changed = since => ({
    field: { fieldPath: 'updatedAt' }, op: 'GREATER_THAN_OR_EQUAL',
    value: { timestampValue: new Date(since - overlap).toISOString() }
  });

  async function query(collectionId, fieldFilter, select) {
    const response = await request(root + ':runQuery' + suffix, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{collectionId}], where: { fieldFilter }, select } })
    });
    if (!response.ok) throw Error('Firestore query failed: ' + response.status);
    const results = await response.json();
    if (!Array.isArray(results) || !results.length || results.some(r => r.error || (!r.readTime && !r.document)))
      throw Error('Incomplete Firestore response');
    return results.filter(r => r.document).map(({ document }) => ({
      ...decodeFields(document.fields || {}), id: document.name.split('/').pop()
    }));
  }

  let ratingsResetAt = 0;
  return {
    get ratingsResetAt() { return ratingsResetAt; },
    async catalog(previous) {
      const changes = await query('openings', changed(previous.catalogReadStartedAt || previous.generatedAt));
      const response = await request(root + '/meta/catalogRemovals' + suffix);
      if (!response.ok && response.status !== 404) throw Error('Catalog removals unavailable: ' + response.status);
      const removals = response.ok ? decodeFields((await response.json()).fields || {}) : {};
      const removed = removals.ids || [];
      ratingsResetAt = Number(removals.ratingsResetAt?.milliseconds || 0);
      const rows = new Map(previous.rows.map(r => [r.id, r]));
      for (const row of changes) rows.set(row.id, row);
      for (const id of removed) rows.delete(id);
      if (!rows.size && previous.rows.length) throw Error('Refusing to publish an empty catalog');
      console.log('Changed tracks: ' + changes.length);
      return [...rows.values()];
    },

    async ratings(previous) {
      if (previous.version !== 1 || previous.rows.some(row => !Array.isArray(row) || row.length !== 13))
        throw Error('Invalid aggregate snapshot');
      const changes = await query('ratings', changed(previous.ratingsReadStartedAt || previous.generatedAt), fields(['openingId']));
      // The app removes a score by deleting fields on the rating document and
      // stamping updatedAt. Re-read all votes for its track, including zero votes.
      const ids = [...new Set(changes.map(r => r.openingId).filter(id => typeof id === 'string' && id))];
      const ratings = [];
      for (let i = 0; i < ids.length; i += 30) {
        ratings.push(...await query('ratings', {
          field: { fieldPath: 'openingId' }, op: 'IN',
          value: { arrayValue: { values: ids.slice(i, i + 30).map(stringValue => ({ stringValue })) } }
        }, fields(['openingId', 'nicknameKey', 'nickname', 'score', 'songScore', 'visualScore'])));
      }
      console.log('Changed scores: ' + changes.length + ', recomputed tracks: ' + ids.length + ', votes: ' + ratings.length);
      return { ratings, ids: new Set(ids) };
    }
  };
}
