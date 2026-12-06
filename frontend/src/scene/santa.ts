// Санта для финальной сцены: шуба, колпак и вместо лица — аватар дарителя.
// Всё рисуется примитивами canvas, сам аватар приходит со своего домена
// (/api/users/:id/avatar), иначе canvas нельзя будет записать в видео.

type Ctx = CanvasRenderingContext2D;

const RED = '#d62828';
const RED_DARK = '#a51d1a';
const FUR = '#fbf3e4';
const BOOT = '#2a1a16';

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawFace(ctx: Ctx, avatar: HTMLImageElement | null, initial: string, r: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  if (avatar && avatar.complete && avatar.naturalWidth > 0) {
    // аватар может быть не квадратным — вписываем по меньшей стороне
    const side = Math.min(avatar.naturalWidth, avatar.naturalHeight);
    const sx = (avatar.naturalWidth - side) / 2;
    const sy = (avatar.naturalHeight - side) / 2;
    ctx.drawImage(avatar, sx, sy, side, side, -r, -r, r * 2, r * 2);
  } else {
    ctx.fillStyle = '#f6d5b8';
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.fillStyle = RED_DARK;
    ctx.font = `800 ${Math.round(r)}px Unbounded, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, 0, 2);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = FUR;
  ctx.stroke();
}

function drawHat(ctx: Ctx, r: number, sway: number) {
  // колпак свисает вбок и чуть покачивается на ходу
  ctx.beginPath();
  ctx.moveTo(-r * 0.95, -r * 0.55);
  ctx.quadraticCurveTo(-r * 0.2, -r * 2.1, r * 0.9 + sway, -r * 1.55);
  ctx.quadraticCurveTo(r * 0.55, -r * 1.05, r * 0.95, -r * 0.55);
  ctx.closePath();
  ctx.fillStyle = RED;
  ctx.fill();

  ellipse(ctx, r * 0.95 + sway, -r * 1.55, r * 0.26, r * 0.26, FUR);

  ctx.beginPath();
  ctx.roundRect(-r * 1.08, -r * 0.78, r * 2.16, r * 0.42, r * 0.2);
  ctx.fillStyle = FUR;
  ctx.fill();
}

export function drawAvatarSanta(
  ctx: Ctx,
  avatar: HTMLImageElement | null,
  initial: string,
  x: number,
  y: number,
  scale: number,
  options: { step?: number; bounce?: number } = {},
) {
  const step = options.step ?? 0;
  ctx.save();
  ctx.translate(x, y - (options.bounce ?? 0));
  ctx.scale(scale, scale);

  // сапоги
  ellipse(ctx, -15, -6 - Math.max(0, step) * 7, 14, 8, BOOT);
  ellipse(ctx, 15, -6 - Math.max(0, -step) * 7, 14, 8, BOOT);

  // шуба
  ctx.beginPath();
  ctx.moveTo(-26, -112);
  ctx.quadraticCurveTo(-44, -60, -40, -18);
  ctx.lineTo(40, -18);
  ctx.quadraticCurveTo(44, -60, 26, -112);
  ctx.closePath();
  ctx.fillStyle = RED;
  ctx.fill();

  ctx.beginPath();
  ctx.roundRect(-43, -28, 86, 14, 7);
  ctx.fillStyle = FUR;
  ctx.fill();
  ctx.fillStyle = FUR;
  ctx.fillRect(-5, -110, 10, 84);

  // ремень с пряжкой
  ctx.fillStyle = BOOT;
  ctx.fillRect(-41, -66, 82, 10);
  ctx.strokeStyle = '#f2c14e';
  ctx.lineWidth = 3;
  ctx.strokeRect(-8, -68, 16, 14);

  // левая рука опущена, правая вытянута вперёд — в ней подарок
  ellipse(ctx, -38, -78 + step * 3, 10, 24, RED_DARK);
  ellipse(ctx, -40, -54 + step * 3, 9, 6, FUR);
  ellipse(ctx, -40, -46 + step * 3, 8, 8, BOOT);

  ctx.save();
  ctx.translate(28, -90);
  ctx.rotate(-1.05);
  ellipse(ctx, 0, 18, 10, 24, RED_DARK);
  ellipse(ctx, 0, 40, 9, 6, FUR);
  ctx.restore();
  ellipse(ctx, 40, -63, 8, 8, BOOT);

  // воротник и голова
  ellipse(ctx, 0, -112, 30, 10, FUR);
  ctx.save();
  ctx.translate(0, -146);
  drawFace(ctx, avatar, initial, 32);
  drawHat(ctx, 32, step * 4);
  ctx.restore();

  ctx.restore();
}
