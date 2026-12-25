const instances = new WeakMap();
const cacheSizeBytes = 10 * 1024 * 1024;

export function getSiteFirestore(app, api) {
  if (instances.has(app)) return instances.get(app);
  let db;
  try {
    db = api.initializeFirestore(app, {
      localCache: api.persistentLocalCache({
        cacheSizeBytes,
        tabManager: api.persistentMultipleTabManager()
      })
    });
  } catch (error) {
    if (error?.code !== 'failed-precondition') throw error;
    db = api.getFirestore(app);
  }
  instances.set(app, db);
  return db;
}

export async function awaitWriteConfirmation(write, waitMs = 1800) {
  let timer;
  try {
    return await Promise.race([
      write.then(value => ({ pending: false, value })),
      new Promise(resolve => { timer = setTimeout(() => resolve({ pending: true }), waitMs); })
    ]);
  } finally {
    clearTimeout(timer);
  }
}
