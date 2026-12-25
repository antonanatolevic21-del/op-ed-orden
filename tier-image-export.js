import { normalizeCoverPosition } from './track-cover-position.js?v=1';

const tileWidth = 144;
const tileHeight = 81;
const gap = 6;
const columns = 10;
const labelWidth = 78;
const padding = 22;
const headerHeight = 86;

function loadImage(source) {
  return new Promise(resolve => {
    const image = new Image();
    const timeout = setTimeout(() => finish(null), 3000);
    function finish(value) {
      clearTimeout(timeout);
      image.onload = null;
      image.onerror = null;
      if (!value) image.removeAttribute('src');
      resolve(value);
    }
    image.crossOrigin = 'anonymous';
    image.referrerPolicy = 'no-referrer';
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = source;
  });
}

async function loadTile(sources) {
  for (const source of sources) {
    const image = await loadImage(source);
    if (image?.naturalWidth && image.naturalHeight) return image;
  }
  return null;
}

function drawCover(context, image, x, y, coverPositionY) {
  const scale = Math.max(tileWidth / image.naturalWidth, tileHeight / image.naturalHeight);
  const width = tileWidth / scale;
  const height = tileHeight / scale;
  context.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) * coverPositionY / 100,
    width, height, x, y, tileWidth, tileHeight);
}

export async function downloadTierImage(board, { title, author, filename, entryFor }) {
  const rows = [...board.querySelectorAll('[data-tier-score]')].map(row => {
    const label = row.querySelector('[data-tier-label]');
    const style = getComputedStyle(label);
    const cards = [...row.querySelectorAll('[data-tier-card]')].map(card => {
      const entry = entryFor(card.dataset.id);
      const thumb = card.querySelector('img');
      const sources = [...new Set([thumb?.dataset.fallback, thumb?.currentSrc, thumb?.getAttribute('src'), ...(entry?.sources || [])].filter(Boolean))];
      return { title: card.title, type: entry?.type || '', coverPositionY: normalizeCoverPosition(entry?.coverPositionY), sources, image: null };
    });
    return {
      label: label.firstElementChild.textContent.trim(),
      ink: style.color,
      background: style.backgroundColor,
      border: style.borderColor,
      cards,
      height: Math.max(1, Math.ceil(cards.length / columns)) * (tileHeight + gap) + gap
    };
  });

  const cards = rows.flatMap(row => row.cards);
  const canvas = document.createElement('canvas');
  canvas.width = padding * 2 + labelWidth + gap + (tileWidth + gap) * columns + gap;
  canvas.height = headerHeight + padding + rows.reduce((height, row) => height + row.height + gap, 0);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable.');

  // Limit concurrent requests so a long board still exports on a slow connection.
  for (let offset = 0; offset < cards.length; offset += 24) {
    await Promise.all(cards.slice(offset, offset + 24).map(async card => {
      card.image = await loadTile(card.sources);
    }));
  }

  context.fillStyle = '#100d18';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#ff75a1';
  context.font = 'bold 26px system-ui, sans-serif';
  context.fillText(title, padding, 38, canvas.width - 2 * padding);
  context.fillStyle = '#b7abc8';
  context.font = '15px system-ui, sans-serif';
  context.fillText(author, padding, 63, canvas.width - 2 * padding);

  let y = headerHeight;
  for (const row of rows) {
    context.fillStyle = row.background;
    context.fillRect(padding, y, labelWidth, row.height);
    context.strokeStyle = row.border;
    context.strokeRect(padding + 0.5, y + 0.5, labelWidth - 1, row.height - 1);
    context.fillStyle = row.ink;
    context.font = 'bold 23px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText(row.label, padding + labelWidth / 2, y + row.height / 2 + 8, labelWidth - 12);
    context.textAlign = 'start';
    const start = padding + labelWidth + gap;
    context.fillStyle = '#1a1424';
    context.fillRect(start, y, canvas.width - start - padding, row.height);
    row.cards.forEach((card, index) => {
      const tileX = start + gap + index % columns * (tileWidth + gap);
      const tileY = y + gap + Math.floor(index / columns) * (tileHeight + gap);
      if (card.image) {
        drawCover(context, card.image, tileX, tileY, card.coverPositionY);
      } else {
        context.fillStyle = '#2c2340';
        context.fillRect(tileX, tileY, tileWidth, tileHeight);
        context.fillStyle = '#76ddd9';
        context.font = 'bold 13px system-ui, sans-serif';
        context.fillText(card.type, tileX + 8, tileY + 27);
        context.fillStyle = '#f4edf9';
        context.font = '14px system-ui, sans-serif';
        context.fillText(card.title, tileX + 8, tileY + 50, tileWidth - 16);
      }
    });
    y += row.height + gap;
  }

  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG encoding failed.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return cards.filter(card => card.sources.length && !card.image).length;
}
