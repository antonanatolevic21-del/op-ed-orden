export function normalizeCoverPosition(value) {
  if (value === null || value === undefined || value === '') return 50;
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(100, Math.max(0, Math.round(number))) : 50;
}

export function coverPositionAttribute(entry) {
  const position = normalizeCoverPosition(entry?.coverPositionY);
  return position === 50 ? '' : ` style="--oc-cover-y:${position}%"`;
}
