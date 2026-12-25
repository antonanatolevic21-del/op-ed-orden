import { normalizeCoverPosition } from './track-cover-position.js?v=1';

const tileWidth = 176;
const tileHeight = 99;
const columns = 8;
const tileGap = 11;
const rowGap = 22;
const labelWidth = 88;
const gutter = 20;
const padding = 28;
const headerHeight = 91;
const gridWidth = columns * tileWidth + (columns - 1) * tileGap;
const gridX = padding + labelWidth + gutter;
const background = '#120f1c';
const fontFamily = 'Arial, "Liberation Sans", sans-serif';
const muted = '#bdb4c6';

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

function captionLines(context, text, width) {
  const lines = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3).map((text, index) => {
    if (context.measureText(text).width <= width && (index !== 2 || lines.length <= 3)) return text;
    const letters = Array.from(text);
    while (letters.length && context.measureText(letters.join('') + '…').width > width) letters.pop();
    return letters.join('') + '…';
  });
}

function drawCard(context, card, x, y) {
  context.save();
  context.beginPath();
  context.roundRect(x, y, tileWidth, tileHeight, 10);
  context.clip();
  if (card.image) {
    drawCover(context, card.image, x, y, card.coverPositionY);
  } else {
    context.fillStyle = '#211a2c';
    context.fillRect(x, y, tileWidth, tileHeight);
    context.fillStyle = muted;
    context.font = `bold 15px ${fontFamily}`;
    context.textAlign = 'center';
    context.fillText(card.type, x + tileWidth / 2, y + 49);
    context.textAlign = 'start';
  }
  const shade = context.createLinearGradient(0, y + 30, 0, y + tileHeight);
  shade.addColorStop(0, 'transparent');
  shade.addColorStop(1, 'rgba(10, 8, 14, .91)');
  context.fillStyle = shade;
  context.fillRect(x, y + 30, tileWidth, tileHeight - 30);
  context.fillStyle = '#fff';
  context.font = `bold 12px ${fontFamily}`;
  const lines = captionLines(context, card.title, tileWidth - 14);
  lines.forEach((line, index) => {
    context.fillText(line, x + 7, y + tileHeight - 7 - (lines.length - 1 - index) * 13);
  });
  context.restore();
}

function drawRow(context, row, y) {
  const centerY = y + row.height / 2;
  context.beginPath();
  context.roundRect(padding + 1, y + 1, labelWidth - 2, row.height - 2, 11);
  context.fillStyle = '#1b1626';
  context.fill();
  context.strokeStyle = row.ink;
  context.lineWidth = 2;
  context.stroke();

  context.textAlign = 'center';
  context.fillStyle = row.ink;
  context.font = row.customLabel ? `bold 14px ${fontFamily}` : `bold 38px ${fontFamily}`;
  const centerX = padding + labelWidth / 2;
  const lines = row.customLabel ? captionLines(context, row.label, labelWidth - 14) : [row.label];
  lines.forEach((line, index) => {
    context.fillText(line, centerX, centerY + 3 - (lines.length - 1 - index) * 15);
  });
  context.fillStyle = muted;
  context.font = `14px ${fontFamily}`;
  context.fillText(`${row.cards.length} шт.`, centerX, centerY + 30);
  context.textAlign = 'start';

  if (!row.cards.length) {
    context.save();
    context.beginPath();
    context.roundRect(gridX + .5, y + .5, gridWidth - 1, row.height - 1, 11);
    context.setLineDash([3, 4]);
    context.strokeStyle = '#41374f';
    context.lineWidth = 1;
    context.stroke();
    context.restore();
  }

  row.cards.forEach((card, index) => {
    const x = gridX + index % columns * (tileWidth + tileGap);
    const top = y + Math.floor(index / columns) * (tileHeight + tileGap);
    drawCard(context, card, x, top);
  });
}

export async function downloadTierImage(board, { title, caption, entryFor }) {
  const rows = [...board.querySelectorAll('[data-tier-score]')].map(row => {
    const label = row.querySelector('[data-tier-label]');
    const labelText = label.firstElementChild;
    const cards = [...row.querySelectorAll('[data-tier-card]')].map(card => {
      const entry = entryFor(card.dataset.id);
      const thumb = card.querySelector('img');
      const sources = [...new Set([thumb?.currentSrc, thumb?.getAttribute('src'), thumb?.dataset.fallback, ...(entry?.sources || [])].filter(Boolean))];
      return { title: card.title, type: entry?.type || '', coverPositionY: normalizeCoverPosition(entry?.coverPositionY), sources, image: null };
    });
    const lines = Math.ceil(cards.length / columns);
    return {
      label: labelText.textContent.trim(),
      customLabel: labelText.classList.contains('oc-tier-label-custom'),
      ink: getComputedStyle(label).color,
      cards,
      height: Math.max(100, lines * (tileHeight + tileGap) - tileGap)
    };
  });

  const cards = rows.flatMap(row => row.cards);
  const canvas = document.createElement('canvas');
  canvas.width = gridX + gridWidth + padding;
  canvas.height = headerHeight + padding + rows.reduce((height, row) => height + row.height, 0)
    + Math.max(0, rows.length - 1) * rowGap;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable.');

  // Limit concurrent requests so a long board still exports on a slow connection.
  for (let offset = 0; offset < cards.length; offset += 24) {
    await Promise.all(cards.slice(offset, offset + 24).map(async card => {
      card.image = await loadTile(card.sources);
    }));
  }

  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#ff567d';
  context.font = `bold 32px ${fontFamily}`;
  context.fillText(title, padding, 59, canvas.width * .55);
  context.fillStyle = muted;
  context.font = `18px ${fontFamily}`;
  context.textAlign = 'right';
  context.fillText(caption, canvas.width - padding, 59, canvas.width * .4);
  context.textAlign = 'start';

  let y = headerHeight;
  for (const row of rows) {
    drawRow(context, row, y);
    y += row.height + rowGap;
  }

  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG encoding failed.');
  return { blob, skipped: cards.filter(card => card.sources.length && !card.image).length };
}
