// Шесть своих персонажей для финальной сцены. Рисуются примитивами canvas,
// чтобы сцену можно было записать в видео без картинок и чужих ассетов.

export const CHARACTER_KINDS = ['deer', 'snowman', 'penguin', 'elf', 'bear', 'cat'] as const;
export type CharacterKind = (typeof CHARACTER_KINDS)[number];

type Ctx = CanvasRenderingContext2D;

function circle(ctx: Ctx, x: number, y: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function triangle(ctx: Ctx, points: [number, number, number, number, number, number], fill: string) {
  const [x1, y1, x2, y2, x3, y3] = points;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function eyes(ctx: Ctx, y: number, gap = 11, color = '#1b1b1b') {
  circle(ctx, -gap, y, 4, color);
  circle(ctx, gap, y, 4, color);
  circle(ctx, -gap + 1.5, y - 1.5, 1.4, '#ffffff');
  circle(ctx, gap + 1.5, y - 1.5, 1.4, '#ffffff');
}

function cheeks(ctx: Ctx, y: number, gap = 18) {
  ellipse(ctx, -gap, y, 5, 3, 'rgba(255, 120, 130, 0.55)');
  ellipse(ctx, gap, y, 5, 3, 'rgba(255, 120, 130, 0.55)');
}

function feet(ctx: Ctx, color: string, step: number) {
  ellipse(ctx, -14, -4 - Math.max(0, step) * 6, 12, 7, color);
  ellipse(ctx, 14, -4 - Math.max(0, -step) * 6, 12, 7, color);
}

const DRAW: Record<CharacterKind, (ctx: Ctx, step: number) => void> = {
  deer(ctx, step) {
    feet(ctx, '#5b3a1e', step);
    ellipse(ctx, 0, -45, 32, 38, '#9a6234');
    ellipse(ctx, 0, -40, 20, 26, '#e8c49a');
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 14, -122);
      ctx.lineTo(side * 26, -150);
      ctx.moveTo(side * 21, -138);
      ctx.lineTo(side * 36, -142);
      ctx.moveTo(side * 25, -148);
      ctx.lineTo(side * 20, -162);
      ctx.stroke();
      ellipse(ctx, side * 30, -112, 11, 6, '#9a6234');
    }
    circle(ctx, 0, -100, 30, '#a86c3a');
    ellipse(ctx, 0, -88, 17, 12, '#e8c49a');
    eyes(ctx, -106);
    circle(ctx, 0, -92, 7, '#e2342b');
    circle(ctx, -2, -94, 2, '#ffb3b3');
  },

  snowman(ctx, step) {
    feet(ctx, '#c9d9e6', step * 0.3);
    circle(ctx, 0, -40, 38, '#ffffff');
    circle(ctx, 0, -40, 38, 'rgba(160, 190, 215, 0.25)');
    circle(ctx, 0, -42, 34, '#ffffff');
    for (const y of [-54, -38, -22]) circle(ctx, 0, y, 3.5, '#2b1712');
    ctx.fillStyle = '#e2342b';
    ctx.fillRect(-28, -78, 56, 11);
    ctx.fillRect(12, -72, 11, 26);
    circle(ctx, 0, -100, 28, '#ffffff');
    ctx.fillStyle = '#1b1b1b';
    ctx.fillRect(-26, -128, 52, 6);
    ctx.fillRect(-17, -158, 34, 32);
    ctx.fillStyle = '#e2342b';
    ctx.fillRect(-17, -134, 34, 6);
    eyes(ctx, -106, 10);
    triangle(ctx, [-2, -100, 4, -94, 24, -96], '#f08a24');
    cheeks(ctx, -92, 16);
  },

  penguin(ctx, step) {
    feet(ctx, '#f08a24', step);
    ellipse(ctx, 0, -62, 36, 58, '#1d2433');
    ellipse(ctx, 0, -52, 25, 42, '#ffffff');
    ellipse(ctx, -34, -58, 9, 26, '#1d2433');
    ellipse(ctx, 34, -58, 9, 26, '#1d2433');
    ctx.fillStyle = '#e2342b';
    ctx.fillRect(-26, -86, 52, 9);
    ctx.fillRect(10, -82, 10, 22);
    eyes(ctx, -100, 10, '#1b1b1b');
    circle(ctx, -10, -100, 6, '#ffffff');
    circle(ctx, 10, -100, 6, '#ffffff');
    circle(ctx, -9, -100, 3, '#1b1b1b');
    circle(ctx, 11, -100, 3, '#1b1b1b');
    triangle(ctx, [-7, -93, 7, -93, 0, -84], '#f08a24');
    cheeks(ctx, -92, 17);
  },

  elf(ctx, step) {
    feet(ctx, '#7a2a1b', step);
    ellipse(ctx, 0, -45, 28, 36, '#1f6b3a');
    ctx.fillStyle = '#2b1712';
    ctx.fillRect(-28, -42, 56, 7);
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(-6, -43, 12, 9);
    triangle(ctx, [-36, -104, -22, -110, -24, -96], '#f3c9a8');
    triangle(ctx, [36, -104, 22, -110, 24, -96], '#f3c9a8');
    circle(ctx, 0, -100, 26, '#f3c9a8');
    triangle(ctx, [-27, -112, 27, -112, 18, -168], '#1f6b3a');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-28, -118, 56, 9);
    circle(ctx, 18, -168, 8, '#ffffff');
    eyes(ctx, -100, 10);
    cheeks(ctx, -91, 15);
    ctx.strokeStyle = '#7a2a1b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -92, 7, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  },

  bear(ctx, step) {
    feet(ctx, '#6b4423', step);
    ellipse(ctx, 0, -46, 34, 40, '#8a5a32');
    ellipse(ctx, 0, -42, 21, 27, '#d9a874');
    circle(ctx, -24, -124, 11, '#8a5a32');
    circle(ctx, 24, -124, 11, '#8a5a32');
    circle(ctx, -24, -124, 5, '#d9a874');
    circle(ctx, 24, -124, 5, '#d9a874');
    circle(ctx, 0, -100, 31, '#8a5a32');
    ellipse(ctx, 0, -90, 15, 11, '#d9a874');
    ellipse(ctx, 0, -95, 6, 4, '#2b1712');
    eyes(ctx, -108, 12);
    cheeks(ctx, -92, 20);
  },

  cat(ctx, step) {
    feet(ctx, '#d9772b', step);
    ellipse(ctx, 0, -46, 30, 38, '#f0953f');
    ellipse(ctx, 0, -40, 18, 25, '#fde3c4');
    triangle(ctx, [-27, -112, -10, -126, -26, -138], '#f0953f');
    triangle(ctx, [27, -112, 10, -126, 26, -138], '#f0953f');
    triangle(ctx, [-23, -116, -14, -124, -23, -131], '#ffc1cf');
    triangle(ctx, [23, -116, 14, -124, 23, -131], '#ffc1cf');
    circle(ctx, 0, -100, 29, '#f0953f');
    ctx.fillStyle = '#d9772b';
    ctx.fillRect(-4, -129, 8, 12);
    eyes(ctx, -103, 11);
    triangle(ctx, [-4, -94, 4, -94, 0, -89], '#e25b6b');
    ctx.strokeStyle = '#7a4a1e';
    ctx.lineWidth = 1.5;
    for (const side of [-1, 1]) {
      for (const dy of [-3, 3]) {
        ctx.beginPath();
        ctx.moveTo(side * 10, -91 + dy);
        ctx.lineTo(side * 30, -94 + dy * 2);
        ctx.stroke();
      }
    }
  },
};

// x, y — точка между ногами; scale 1 — персонаж ростом около 160 px
export function drawCharacter(
  ctx: Ctx,
  kind: CharacterKind,
  x: number,
  y: number,
  scale: number,
  options: { step?: number; bounce?: number; flip?: boolean } = {},
) {
  ctx.save();
  ctx.translate(x, y - (options.bounce ?? 0));
  ctx.scale(options.flip ? -scale : scale, scale);
  DRAW[kind](ctx, options.step ?? 0);
  ctx.restore();
}

export function isCharacterKind(value: unknown): value is CharacterKind {
  return typeof value === 'string' && (CHARACTER_KINDS as readonly string[]).includes(value);
}
