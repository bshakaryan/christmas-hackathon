import React, { useEffect, useRef, useState } from 'react';
import { DraggableBottomSheet } from './UiKit';
import { useI18n } from '../lib/i18n';
import { triggerHaptic } from '../lib/telegram';

interface ImageCropSheetProps {
  file: File | null;
  title: string;
  aspect: number;
  shape: 'circle' | 'rect';
  outputWidth?: number;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function ImageCropSheet({
  file,
  title,
  aspect,
  shape,
  outputWidth = 800,
  onCancel,
  onConfirm,
}: ImageCropSheetProps) {
  const { t } = useI18n();
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 340, h: 260 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [error, setError] = useState('');
  const [applying, setApplying] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);

  useEffect(() => {
    if (!file) {
      setObjectUrl(null);
      setImgSize(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setError('');
      return;
    }

    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    setImgSize(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setError('');
    setApplying(false);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !file) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [file]);

  const frameSize = (() => {
    if (shape === 'circle') {
      const side = Math.max(140, Math.min(stageSize.w - 40, stageSize.h - 32, 224));
      return { w: side, h: side };
    }
    const maxW = Math.max(180, stageSize.w - 28);
    const maxH = Math.max(100, stageSize.h - 28);
    let w = maxW;
    let h = w / aspect;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    return { w, h };
  })();

  const baseScale = imgSize
    ? Math.max(frameSize.w / imgSize.w, frameSize.h / imgSize.h)
    : 1;
  const effectiveScale = baseScale * zoom;
  const dispW = imgSize ? imgSize.w * effectiveScale : 0;
  const dispH = imgSize ? imgSize.h * effectiveScale : 0;

  function clampOffsetForZoom(nextOffset: { x: number; y: number }, targetZoom: number) {
    if (!imgSize) return { x: 0, y: 0 };
    const scale = baseScale * targetZoom;
    const maxX = Math.max(0, (imgSize.w * scale - frameSize.w) / 2);
    const maxY = Math.max(0, (imgSize.h * scale - frameSize.h) / 2);
    return {
      x: clamp(nextOffset.x, -maxX, maxX),
      y: clamp(nextOffset.y, -maxY, maxY),
    };
  }

  function handleZoomChange(nextZoomRaw: number) {
    const nextZoom = clamp(nextZoomRaw, MIN_ZOOM, MAX_ZOOM);
    setZoom(nextZoom);
    setOffset((prev) => clampOffsetForZoom(prev, nextZoom));
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!imgSize) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.has(e.pointerId) || !imgSize) return;
    const prevPt = pointersRef.current.get(e.pointerId)!;
    const dx = e.clientX - prevPt.x;
    const dy = e.clientY - prevPt.y;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      setOffset((prev) => clampOffsetForZoom({ x: prev.x + dx, y: prev.y + dy }, zoom));
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinchDistRef.current && pinchDistRef.current > 0) {
        const ratio = dist / pinchDistRef.current;
        handleZoomChange(zoom * ratio);
      }
      pinchDistRef.current = dist;
    }
  }

  function handlePointerUpOrCancel(e: React.PointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (pointersRef.current.size < 2) {
      pinchDistRef.current = null;
    }
  }

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    if (!imgSize) return;
    e.preventDefault();
    const delta = -e.deltaY * 0.0025;
    handleZoomChange(zoom + delta);
  }

  function handleApply() {
    const img = imgRef.current;
    if (!img || !imgSize) return;

    setApplying(true);
    try {
      const outW = Math.round(outputWidth);
      const outH = Math.round(outputWidth / aspect);
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setError(t('canvasUnavailable'));
        setApplying(false);
        return;
      }

      const cropLeftScaled = (dispW - frameSize.w) / 2 - offset.x;
      const cropTopScaled = (dispH - frameSize.h) / 2 - offset.y;

      const sw = frameSize.w / effectiveScale;
      const sh = frameSize.h / effectiveScale;
      const sx = clamp(cropLeftScaled / effectiveScale, 0, Math.max(0, imgSize.w - sw));
      const sy = clamp(cropTopScaled / effectiveScale, 0, Math.max(0, imgSize.h - sh));

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      triggerHaptic('success');
      onConfirm(dataUrl);
    } catch {
      setError(t('cropFailedError'));
      setApplying(false);
    }
  }

  return (
    <DraggableBottomSheet
      open={Boolean(file)}
      onClose={onCancel}
      title={title}
      ariaLabel={title}
    >
      <div
        style={{
          width: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
          padding: '4px 16px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          onWheel={handleWheel}
          style={{
            position: 'relative',
            width: '100%',
            height: shape === 'circle' ? 268 : 232,
            borderRadius: 18,
            overflow: 'hidden',
            background: '#111827',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            touchAction: 'none',
            userSelect: 'none',
            cursor: imgSize ? 'grab' : 'default',
          }}
        >
          {objectUrl && (
            <img
              ref={imgRef}
              src={objectUrl}
              alt="Crop preview"
              draggable={false}
              onLoad={(e) => {
                const target = e.currentTarget;
                if (target.naturalWidth > 0 && target.naturalHeight > 0) {
                  setImgSize({ w: target.naturalWidth, h: target.naturalHeight });
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                }
              }}
              onError={() => setError(t('cropLoadError'))}
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: imgSize ? dispW : '100%',
                height: imgSize ? dispH : '100%',
                maxWidth: 'none',
                maxHeight: 'none',
                objectFit: imgSize ? 'fill' : 'contain',
                transform: `translate3d(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px), 0)`,
                pointerEvents: 'none',
                display: 'block',
              }}
            />
          )}

          {/* Dimmed mask outside selected region + Instagram-style 3x3 grid */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              width: frameSize.w,
              height: frameSize.h,
              borderRadius: shape === 'circle' ? '999px' : 14,
              border: '2px solid rgba(255, 255, 255, 0.94)',
              boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.52)',
              pointerEvents: 'none',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: 'inherit',
                overflow: 'hidden',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  left: '33.333%',
                  top: 0,
                  bottom: 0,
                  width: 1,
                  background: 'rgba(255, 255, 255, 0.42)',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  left: '66.666%',
                  top: 0,
                  bottom: 0,
                  width: 1,
                  background: 'rgba(255, 255, 255, 0.42)',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  top: '33.333%',
                  left: 0,
                  right: 0,
                  height: 1,
                  background: 'rgba(255, 255, 255, 0.42)',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  top: '66.666%',
                  left: 0,
                  right: 0,
                  height: 1,
                  background: 'rgba(255, 255, 255, 0.42)',
                }}
              />
            </div>
          </div>
        </div>

        <p
          style={{
            margin: 0,
            textAlign: 'center',
            fontSize: 13,
            color: error ? 'var(--festive-red)' : 'var(--hint_color)',
          }}
        >
          {error || t('cropHint')}
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, width: '100%' }}>
          <button
            type="button"
            className="tg-button-ios secondary"
            style={{ width: '100%', minWidth: 0 }}
            onClick={() => {
              triggerHaptic('light');
              onCancel();
            }}
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            className="tg-button-ios"
            style={{ width: '100%', minWidth: 0 }}
            disabled={!imgSize || applying}
            onClick={handleApply}
          >
            {applying ? t('saving') : t('applyCrop')}
          </button>
        </div>
      </div>
    </DraggableBottomSheet>
  );
}
