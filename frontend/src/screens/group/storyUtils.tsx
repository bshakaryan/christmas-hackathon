import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '../../lib/telegram';

interface StoryBarsProps {
  count: number;
  activeIndex: number;
  fillRef: React.RefObject<HTMLElement | null>;
  staticActive?: boolean;
}

export function StoryBars({ count, activeIndex, fillRef, staticActive = false }: StoryBarsProps) {
  return (
    <div className="wrapped-bars" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="wrapped-bar">
          <i
            ref={i === activeIndex ? fillRef : undefined}
            style={{ width: i < activeIndex || (i === activeIndex && staticActive) ? '100%' : '0%' }}
          />
        </span>
      ))}
    </div>
  );
}

interface UseStoryGesturesOptions {
  activeKey: string;
  durationMs: number | null;
  paused?: boolean;
  canPrev: boolean;
  canNext?: boolean;
  onNext: () => void;
  onPrev: () => void;
  onInteract?: () => void;
}

interface PointerStart {
  id: number;
  x: number;
  y: number;
  time: number;
  moved: boolean;
}

export function useStoryGestures({
  activeKey,
  durationMs,
  paused = false,
  canPrev,
  canNext = true,
  onNext,
  onPrev,
  onInteract,
}: UseStoryGesturesOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLElement | null>(null);

  const [holding, setHolding] = useState(false);
  const holdingRef = useRef(false);
  const elapsedRef = useRef(0);
  const durationRef = useRef(durationMs);
  const pausedRef = useRef(paused);
  const onNextRef = useRef(onNext);
  const onPrevRef = useRef(onPrev);
  const onInteractRef = useRef(onInteract);

  durationRef.current = durationMs;
  pausedRef.current = paused;
  onNextRef.current = onNext;
  onPrevRef.current = onPrev;
  onInteractRef.current = onInteract;

  const pointerRef = useRef<PointerStart | null>(null);
  const holdTimerRef = useRef<number | undefined>(undefined);

  function clearHold() {
    window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = undefined;
  }

  function reset() {
    elapsedRef.current = 0;
    if (fillRef.current) {
      fillRef.current.style.width = durationRef.current === null ? '100%' : '0%';
    }
  }

  useEffect(() => {
    elapsedRef.current = 0;
    if (fillRef.current) {
      fillRef.current.style.width = durationRef.current === null ? '100%' : '0%';
    }

    let frame = 0;
    let last = performance.now();
    let fired = false;

    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const dur = durationRef.current;

      if (dur === null) {
        if (fillRef.current) fillRef.current.style.width = '100%';
      } else if (!pausedRef.current && !holdingRef.current && !fired) {
        elapsedRef.current += dt;
        const ratio = Math.min(1, elapsedRef.current / dur);
        if (fillRef.current) {
          fillRef.current.style.width = `${ratio * 100}%`;
        }
        if (elapsedRef.current >= dur) {
          fired = true;
          onNextRef.current();
          return;
        }
      }

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [activeKey]);

  useEffect(() => () => clearHold(), []);

  function triggerPrev() {
    triggerHaptic('light');
    if (canPrev) {
      onPrevRef.current();
    } else {
      reset();
    }
  }

  function triggerNext() {
    if (!canNext) return;
    triggerHaptic('light');
    onNextRef.current();
  }

  const gestureHandlers: React.HTMLAttributes<HTMLDivElement> = {
    onPointerDown(e) {
      onInteractRef.current?.();
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, textarea, select, [data-no-story="true"]')) {
        return;
      }

      pointerRef.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
        moved: false,
      };
      clearHold();
      holdTimerRef.current = window.setTimeout(() => {
        holdingRef.current = true;
        setHolding(true);
      }, 180);
    },
    onPointerMove(e) {
      const start = pointerRef.current;
      if (!start || start.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) {
        start.moved = true;
        clearHold();
      }
    },
    onPointerUp(e) {
      const start = pointerRef.current;
      if (!start || start.id !== e.pointerId) return;
      pointerRef.current = null;
      clearHold();

      if (holdingRef.current) {
        holdingRef.current = false;
        setHolding(false);
        return;
      }

      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      const dt = performance.now() - start.time;

      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3 && dt < 650) {
        if (dx < 0) triggerNext();
        else triggerPrev();
        return;
      }

      if (!start.moved && dt < 240 && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / rect.width;
        if (relX < 0.35) triggerPrev();
        else triggerNext();
      }
    },
    onPointerCancel() {
      pointerRef.current = null;
      clearHold();
      if (holdingRef.current) {
        holdingRef.current = false;
        setHolding(false);
      }
    },
  };

  return { containerRef, fillRef, holding, reset, gestureHandlers };
}
