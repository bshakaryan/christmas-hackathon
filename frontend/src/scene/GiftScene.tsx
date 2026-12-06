import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { createJinglePlayer } from '../lib/jingle';
import { triggerHaptic } from '../lib/telegram';
import { drawAvatarSanta } from './santa';

export interface SceneData {
  santaName: string;
  santaAvatar: string | null;
  recipientName: string;
  giftTitle: string;
  groupName: string;
}

// Холст 9:16 — как сторис, чтобы видео сразу подходило для Telegram и Instagram
const W = 540;
const H = 960;
const DURATION = 10; // секунд
const GROUND = 800;
const TREE_X = 390;

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3));
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

interface Labels {
  forText: string;
  fromText: string;
}

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawGift(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.fillStyle = '#e2342b';
  ctx.fillRect(x - size / 2, y - size, size, size);
  ctx.fillStyle = '#c42a22';
  ctx.fillRect(x - size / 2 - 4, y - size - 10, size + 8, 14);
  ctx.fillStyle = '#fde68a';
  ctx.fillRect(x - 5, y - size - 10, 10, size + 10);
  ctx.beginPath();
  ctx.ellipse(x - 12, y - size - 16, 12, 8, -0.5, 0, Math.PI * 2);
  ctx.ellipse(x + 12, y - size - 16, 12, 8, 0.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawTree(ctx: CanvasRenderingContext2D, t: number) {
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(TREE_X - 16, GROUND - 60, 32, 60);
  const tiers = [
    { y: GROUND - 50, w: 230, h: 170, c: '#1f6b3a' },
    { y: GROUND - 170, w: 190, h: 150, c: '#23804a' },
    { y: GROUND - 280, w: 140, h: 130, c: '#2a8a4c' },
  ];
  for (const tier of tiers) {
    ctx.beginPath();
    ctx.moveTo(TREE_X - tier.w / 2, tier.y);
    ctx.lineTo(TREE_X + tier.w / 2, tier.y);
    ctx.lineTo(TREE_X, tier.y - tier.h);
    ctx.closePath();
    ctx.fillStyle = tier.c;
    ctx.fill();
  }
  // игрушки мигают по очереди
  const balls = [
    [-60, -80], [50, -110], [-20, -150], [40, -210], [-45, -230], [10, -300], [-25, -340], [30, -360],
  ];
  const colors = ['#e2342b', '#fde68a', '#f7c3cf', '#ffffff'];
  balls.forEach(([dx, dy], i) => {
    const on = Math.sin(t * 4 + i) > -0.3;
    ctx.beginPath();
    ctx.arc(TREE_X + dx, GROUND + dy, 8, 0, Math.PI * 2);
    ctx.fillStyle = on ? colors[i % colors.length] : 'rgba(255,255,255,0.25)';
    ctx.fill();
  });
  // звезда на верхушке
  ctx.save();
  ctx.translate(TREE_X, GROUND - 420);
  ctx.rotate(Math.sin(t * 1.5) * 0.15);
  ctx.fillStyle = '#fde68a';
  ctx.shadowColor = '#fde68a';
  ctx.shadowBlur = 20 + Math.sin(t * 3) * 8;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 26 : 11;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// гирлянда-растяжка: на каждой лампочке — буква названия группы
function drawGarland(ctx: CanvasRenderingContext2D, text: string, t: number) {
  const letters = Array.from(text.toUpperCase()).slice(0, 14);
  const x0 = 40;
  const x1 = W - 40;
  const top = 120;
  const sag = 70;
  ctx.strokeStyle = '#2b1712';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0, top);
  ctx.quadraticCurveTo(W / 2, top + sag * 2, x1, top);
  ctx.stroke();

  const colors = ['#e2342b', '#fde68a', '#5fd38d', '#f7c3cf', '#7cc4ff'];
  letters.forEach((letter, i) => {
    const p = letters.length === 1 ? 0.5 : (i + 0.5) / letters.length;
    const x = (1 - p) * (1 - p) * x0 + 2 * (1 - p) * p * (W / 2) + p * p * x1;
    const y = (1 - p) * (1 - p) * top + 2 * (1 - p) * p * (top + sag * 2) + p * p * top + 22;
    const lit = Math.sin(t * 5 - i * 0.7) > -0.2;
    const color = colors[i % colors.length];
    ctx.save();
    if (lit) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, 15, 19, 0, 0, Math.PI * 2);
    ctx.fillStyle = lit ? color : 'rgba(255,255,255,0.2)';
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#2b1712';
    ctx.fillRect(x - 5, y - 24, 10, 7);
    if (letter.trim()) {
      ctx.font = '600 15px Unbounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#2b1712';
      ctx.fillText(letter, x, y + 1);
    }
  });
}

function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  ctx.font = '600 20px Unbounded, sans-serif';
  const w = Math.min(ctx.measureText(text).width + 28, 300);
  roundRect(ctx, x - w / 2, y - 22, w, 36, 18);
  ctx.fillStyle = '#fbf3e4';
  ctx.fill();
  ctx.fillStyle = '#a51d1a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y - 3, 280);
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  t: number,
  scene: SceneData,
  avatar: HTMLImageElement | null,
  flakes: Flake[],
  labels: Labels,
) {
  // небо и луна
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1d3a5c');
  sky.addColorStop(1, '#0f1f38');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(253, 230, 138, 0.9)';
  ctx.beginPath();
  ctx.arc(90, 470, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#18324f';
  ctx.beginPath();
  ctx.arc(106, 460, 36, 0, Math.PI * 2);
  ctx.fill();

  drawGarland(ctx, scene.groupName, t);

  // сугробы
  ctx.fillStyle = '#eaf3f8';
  ctx.beginPath();
  ctx.moveTo(0, GROUND - 10);
  ctx.quadraticCurveTo(W * 0.3, GROUND - 50, W * 0.6, GROUND - 15);
  ctx.quadraticCurveTo(W * 0.85, GROUND + 10, W, GROUND - 25);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();

  drawTree(ctx, t);

  // таймлайн: 0.8–4.2 с идёт к ёлке, 4.2–5.4 кладёт подарок, потом радуется
  const walk = ease((t - 0.8) / 3.4);
  const charX = -90 + walk * 330;
  const walking = t > 0.8 && t < 4.2;
  const step = walking ? Math.sin(t * 12) : 0;
  const celebrating = t > 5.4;
  const bounce = walking ? Math.abs(Math.sin(t * 12)) * 6 : celebrating ? Math.abs(Math.sin(t * 6)) * 18 : 0;

  const place = ease((t - 4.2) / 1.2);
  const handX = charX + 46;
  const handY = GROUND - 70 - bounce;
  const restX = TREE_X - 70;
  const giftX = handX + (restX - handX) * place;
  const giftY = handY + (GROUND - 4 - handY) * place - Math.sin(place * Math.PI) * 60;
  const landed = place >= 1;
  const giftBounce = landed ? Math.abs(Math.sin((t - 5.4) * 5)) * 8 * Math.max(0, 1 - (t - 5.4) / 3) : 0;
  drawGift(ctx, giftX, giftY - giftBounce, 54);

  const initial = scene.santaName.trim().charAt(0).toUpperCase() || '🎅';
  drawAvatarSanta(ctx, avatar, initial, charX, GROUND + 2, 1.15, { step, bounce });
  if (charX > -40) drawLabel(ctx, scene.santaName, charX, GROUND - 250 - bounce);

  // ярлык с названием подарка
  if (landed && scene.giftTitle) {
    const a = clamp01((t - 5.4) / 0.6);
    ctx.globalAlpha = a;
    ctx.font = '700 30px Caveat, cursive';
    const text = `🎁 ${scene.giftTitle}`;
    const w = Math.min(ctx.measureText(text).width + 30, W - 40);
    const x = Math.min(Math.max(restX, w / 2 + 20), W - w / 2 - 20);
    roundRect(ctx, x - w / 2, GROUND + 30, w, 48, 10);
    ctx.fillStyle = '#fffaf0';
    ctx.fill();
    ctx.fillStyle = '#a51d1a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, GROUND + 55, W - 70);
    ctx.globalAlpha = 1;
  }

  // титры
  const titles = clamp01((t - 5.8) / 0.8);
  if (titles > 0) {
    ctx.globalAlpha = titles;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fbf3e4';
    // длинное имя — шрифт поменьше, чтобы не сжимать буквы
    let size = 40;
    do {
      ctx.font = `800 ${size}px Unbounded, sans-serif`;
      size -= 2;
    } while (ctx.measureText(labels.forText).width > W - 50 && size > 20);
    ctx.fillText(labels.forText, W / 2, 300 + (1 - titles) * 20, W - 40);
    ctx.font = '700 40px Caveat, cursive';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(labels.fromText, W / 2, 350 + (1 - titles) * 20, W - 50);
    ctx.globalAlpha = 1;
  }

  ctx.font = '600 14px Unbounded, sans-serif';
  ctx.fillStyle = 'rgba(29, 58, 92, 0.75)';
  ctx.textAlign = 'center';
  ctx.fillText(`SANTA WRAPPED · ${new Date().getFullYear()}`, W / 2, H - 40);

  // снег поверх всего
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  for (const f of flakes) {
    const y = (f.y + t * f.speed) % (H + 20);
    const x = f.x + Math.sin(t + f.y) * 12;
    ctx.beginPath();
    ctx.arc(x, y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return null;
  const options = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  return options.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

export function GiftScene({
  scene,
  musicOn,
  onRecordingChange,
  onReplay,
}: {
  scene: SceneData;
  musicOn: boolean;
  onRecordingChange?: (recording: boolean) => void;
  onReplay?: () => void;
}) {
  const { t, tf } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const startRef = useRef(0);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const mimeType = useMemo(pickMimeType, []);
  const canRecord = Boolean(mimeType && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype);

  const avatarRef = useRef<HTMLImageElement | null>(null);
  const labels: Labels = {
    forText: tf('sceneFor', { name: scene.recipientName }),
    fromText: tf('sceneFrom', { name: scene.santaName }),
  };

  const flakes = useMemo<Flake[]>(
    () =>
      Array.from({ length: 60 }, () => ({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.5 + Math.random() * 3.5,
        speed: 30 + Math.random() * 60,
      })),
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let frame = 0;
    let cancelled = false;

    // аватар грузится параллельно — пока его нет, рисуется заглушка с буквой
    avatarRef.current = null;
    if (scene.santaAvatar) {
      const img = new Image();
      img.onload = () => {
        if (!cancelled) avatarRef.current = img;
      };
      img.src = scene.santaAvatar;
    }

    // шрифты в canvas подхватываются только после загрузки
    void Promise.all([
      document.fonts.load('600 20px Unbounded'),
      document.fonts.load('800 40px Unbounded'),
      document.fonts.load('700 30px Caveat'),
    ])
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        startRef.current = performance.now();
        const loop = () => {
          const elapsed = (performance.now() - startRef.current) / 1000;
          drawFrame(ctx, Math.min(elapsed, DURATION + 30), scene, avatarRef.current, flakes, labels);
          frame = requestAnimationFrame(loop);
        };
        loop();
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [scene]);

  function replay() {
    triggerHaptic('light');
    startRef.current = performance.now();
    onReplay?.();
  }

  async function saveVideo() {
    const canvas = canvasRef.current;
    if (!canvas || !mimeType || recording) return;
    setRecording(true);
    onRecordingChange?.(true);
    setError('');
    triggerHaptic('medium');

    // для записи — своя копия мелодии, чтобы звук попал в файл
    const music = musicOn ? createJinglePlayer() : null;
    music?.start();
    const stream = canvas.captureStream(30);
    music?.stream()?.getAudioTracks().forEach((track) => stream.addTrack(track));

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));

    startRef.current = performance.now();
    recorder.start(250);
    await new Promise((r) => window.setTimeout(r, DURATION * 1000));
    recorder.stop();
    await done;
    music?.stop();
    stream.getTracks().forEach((track) => track.stop());

    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
    const file = new File(chunks, `santa-wrapped.${ext}`, { type: mimeType.split(';')[0] });

    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Santa Wrapped' });
      } else {
        const url = URL.createObjectURL(file);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
      triggerHaptic('success');
    } catch (err) {
      // отмена окна «Поделиться» — не ошибка
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setRecording(false);
      onRecordingChange?.(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        style={{
          width: '100%',
          maxHeight: '58vh',
          objectFit: 'contain',
          borderRadius: 18,
          boxShadow: '0 18px 36px -14px rgba(0,0,0,0.5)',
          background: '#1d3a5c',
        }}
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="wrapped-btn ghost" style={{ flex: 1 }} onClick={replay} disabled={recording}>
          <RotateCcw size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          {t('sceneReplay')}
        </button>
        {canRecord && (
          <button type="button" className="wrapped-btn ghost" style={{ flex: 1 }} onClick={saveVideo} disabled={recording}>
            <Download size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {recording ? t('sceneRecording') : t('sceneSave')}
          </button>
        )}
      </div>
      {error && <p style={{ margin: 0, fontSize: 13, color: '#fecaca', textAlign: 'center' }}>{error}</p>}
    </div>
  );
}
