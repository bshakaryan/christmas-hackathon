import type { GroupWrappedStats } from '../../types';

interface PosterLabels {
  title: string;
  strip: string;
  gifts: string;
  messages: string;
  solved: string;
  letters: string;
  thanks: string;
  awardsTitle: string;
  awardDesc: Record<string, string>;
}

const AWARD_EMOJI: Record<string, string> = {
  sherlock: '🕵️',
  disguise: '🥷',
  fastest: '⚡',
  chatty: '💬',
  poet: '✍️',
};

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

export async function renderGroupWrappedImage(
  stats: GroupWrappedStats,
  slide: number,
  labels: PosterLabels,
): Promise<Blob> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas unavailable');
  }

  const isGreen = slide === 2 && stats.awards.length > 0;
  const bg = isGreen ? '#1f6b3a' : slide === 0 ? '#e2342b' : '#fbf3e4';
  const fg = isGreen || slide === 0 ? '#fbf3e4' : '#2a1a16';
  const accent = isGreen ? '#fde68a' : slide === 0 ? '#fde68a' : '#e2342b';
  const cardBg = isGreen
    ? 'rgba(255, 255, 255, 0.12)'
    : slide === 0
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(165, 29, 26, 0.08)';
  const cardBorder = isGreen || slide === 0 ? 'rgba(255, 255, 255, 0.22)' : 'rgba(165, 29, 26, 0.16)';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Decorative festive sparkles
  ctx.fillStyle = isGreen || slide === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(226,52,43,0.1)';
  const dots = [
    [130, 170, 9],
    [940, 230, 12],
    [220, 480, 6],
    [890, 620, 8],
    [150, 1180, 10],
    [920, 1460, 11],
    [260, 1710, 7],
  ];
  for (const [dx, dy, dr] of dots) {
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Top label
  ctx.fillStyle = accent;
  ctx.font = '700 28px Unbounded, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('GROUP WRAPPED ✦ 2026', 84, 130);

  // Title
  ctx.fillStyle = fg;
  ctx.font = '800 58px Unbounded, sans-serif';
  let y = 215;
  for (const line of wrapTextLines(ctx, labels.title.toUpperCase(), W - 168).slice(0, 2)) {
    ctx.fillText(line, 84, y);
    y += 72;
  }

  // Strip badge
  y += 14;
  ctx.save();
  ctx.translate(W / 2, y + 34);
  ctx.rotate(-0.025);
  ctx.fillStyle = isGreen ? '#fde68a' : '#f7c3cf';
  roundRectPath(ctx, -460, -34, 920, 68, 18);
  ctx.fill();
  ctx.fillStyle = isGreen ? '#1f6b3a' : '#a51d1a';
  ctx.font = '800 30px Unbounded, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`✦ ${labels.strip.toUpperCase()} ✦`, 0, 2);
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  y += 130;

  if (isGreen) {
    ctx.fillStyle = accent;
    ctx.font = '700 30px Unbounded, sans-serif';
    ctx.fillText(`🏆 ${labels.awardsTitle.toUpperCase()}`, 84, y);
    y += 46;

    for (const award of stats.awards.slice(0, 5)) {
      const desc = labels.awardDesc[award.code] || award.code;
      const people = award.people.map((p) => p.name).join(', ');
      const boxH = 180;

      ctx.fillStyle = cardBg;
      ctx.strokeStyle = cardBorder;
      ctx.lineWidth = 2;
      roundRectPath(ctx, 84, y, W - 168, boxH, 32);
      ctx.fill();
      ctx.stroke();

      ctx.font = '56px sans-serif';
      ctx.fillText(AWARD_EMOJI[award.code] || '🎁', 120, y + 108);

      ctx.fillStyle = fg;
      ctx.font = '700 36px Inter, sans-serif';
      const peopleLines = wrapTextLines(ctx, people, W - 360);
      ctx.fillText(peopleLines[0], 210, y + 76);

      ctx.fillStyle = isGreen ? 'rgba(251,243,228,0.85)' : 'rgba(42,26,22,0.8)';
      ctx.font = '500 28px Inter, sans-serif';
      const descLines = wrapTextLines(ctx, desc, W - 360);
      ctx.fillText(descLines[0], 210, y + 126);
      if (descLines[1]) {
        ctx.fillText(descLines[1], 210, y + 160);
      }

      y += boxH + 24;
    }
  } else {
    const statItems = [
      { value: String(stats.received || stats.gifts), label: labels.gifts },
      { value: String(stats.messages), label: labels.messages },
      { value: `${stats.solved}/${stats.played || stats.gifts}`, label: labels.solved },
      { value: String(stats.letters), label: labels.letters },
      { value: String(stats.thanks), label: labels.thanks },
    ];

    for (const item of statItems) {
      const boxH = 200;
      ctx.fillStyle = cardBg;
      ctx.strokeStyle = cardBorder;
      ctx.lineWidth = 2;
      roundRectPath(ctx, 84, y, W - 168, boxH, 32);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.font = '800 84px Unbounded, sans-serif';
      ctx.fillText(item.value, 126, y + 108);

      ctx.fillStyle = fg;
      ctx.font = '600 34px Inter, sans-serif';
      ctx.fillText(item.label, 126, y + 162);

      y += boxH + 26;
    }
  }

  // Footer
  ctx.fillStyle = isGreen || slide === 0 ? 'rgba(251,243,228,0.6)' : 'rgba(42,26,22,0.5)';
  ctx.font = '700 24px Unbounded, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SECRET SANTA • MINI APP', W / 2, H - 76);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to render wrapped image'));
    }, 'image/png');
  });
}
