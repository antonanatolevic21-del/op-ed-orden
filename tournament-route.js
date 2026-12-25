(() => {
  const legacy = new URL(location.href);
  if (legacy.searchParams.get('view') !== 'tournaments' && !legacy.searchParams.has('tournament')) return;
  const destination = new URL('events.html?mode=tournaments', legacy);
  const code = legacy.searchParams.get('tournament');
  if (code) destination.searchParams.set('tournament', code);
  location.replace(destination.href);
})();
