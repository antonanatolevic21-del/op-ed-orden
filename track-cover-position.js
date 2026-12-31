export function normalizeCoverPosition(value) {
  if (value === null || value === undefined || value === '') return 50;
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(100, Math.max(0, Math.round(number))) : 50;
}

export function coverPositionAttribute(entry) {
  const position = normalizeCoverPosition(entry?.coverPositionY);
  return position === 50 ? '' : ` style="--oc-cover-y:${position}%"`;
}

// Use integer multiples of 16×9 so even tiny and odd-sized inputs produce an exact frame.
export function coverFrameSize(width, height) {
  const unit = Math.min(120, Math.ceil(Math.max(width / 16, height / 9)));
  return { width: unit * 16, height: unit * 9 };
}

export function paintTrackCover(ctx, source, x, y, width, height, positionY = 50) {
  const w = source.naturalWidth || source.width;
  const h = source.naturalHeight || source.height;
  const scale = Math.min(width / w, height / h);
  const dw = w * scale, dh = h * scale;
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, width, height);
  ctx.drawImage(source, x + (width - dw) / 2, y + (height - dh) * positionY / 100, dw, dh);
}
