import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, X } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { createJinglePlayer, type JinglePlayer } from '../../lib/jingle';
import { triggerHaptic } from '../../lib/telegram';
import { GiftScene } from '../../scene/GiftScene';
import type { WrappedClue, WrappedState } from '../../types';
import { StoryBars, useStoryGestures } from './storyUtils';

type Step = 'intro' | 'clue' | 'reveal' | 'letter' | 'scene';
const THEMES: Record<Step, string> = { intro: 'ice', clue: 'blue', reveal: 'red', letter: 'stripes', scene: 'night' };

const CONFETTI_COLORS = ['#fde68a', '#f7c3cf', '#ffffff', '#e2342b', '#1f6b3a', '#fbf3e4'];

export function Confetti({ count = 46 }: { count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: `${Math.random() * 100}%`,
        delay: `${Math.random() * 0.8}s`,
        duration: `${2 + Math.random() * 1.6}s`,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      })),
    [count],
  );
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i
          key={i}
          style={{ left: p.left, background: p.color, animationDelay: p.delay, animationDuration: p.duration }}
        />
      ))}
    </div>
  );
}

export function FallingSnow({ count = 24 }: { count?: number }) {
  const flakes = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        left: `${Math.random() * 100}%`,
        size: 4 + Math.random() * 10,
        duration: `${5 + Math.random() * 6}s`,
        delay: `${-Math.random() * 8}s`,
      })),
    [count],
  );
  return (
    <div className="falling-snow" aria-hidden="true">
      {flakes.map((f, i) => (
        <i
          key={i}
          style={{ left: f.left, width: f.size, height: f.size, animationDuration: f.duration, animationDelay: f.delay }}
        />
      ))}
    </div>
  );
}

// бегущая строка: текст повторяется дважды, чтобы цикл анимации был бесшовным
export function Marquee({ children, className = '', reverse = false }: { children: React.ReactNode; className?: string; reverse?: boolean }) {
  const items = Array.from({ length: 4 }, (_, i) => <span key={i}>{children}</span>);
  return (
    <div className={`marquee ${className}`} aria-hidden="true">
      <div className={`marquee-track ${reverse ? 'reverse' : ''}`}>
        {items}
        {items}
      </div>
    </div>
  );
}

function ItsTime({ base, char }: { base: string; char: string }) {
  return (
    <>
      {base}
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} className="stretch-letter" style={{ animationDelay: `${i * 0.12}s` }}>
          {char}
        </span>
      ))}
      {' ✦'}
    </>
  );
}

// письмо «пишется» на глазах; тап по листу показывает всё сразу
function useTypewriter(text: string, enabled: boolean) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    setShown(0);
    const timer = window.setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          window.clearInterval(timer);
          return n;
        }
        return n + 1;
      });
    }, 32);
    return () => window.clearInterval(timer);
  }, [text, enabled]);
  return { visible: text.slice(0, shown), done: shown >= text.length, finish: () => setShown(text.length) };
}

interface SantaWrappedProps {
  groupId: string;
  onClose: (finished: boolean) => void;
}

export function SantaWrapped({ groupId, onClose }: SantaWrappedProps) {
  const { t, tf } = useI18n();
  const [game, setGame] = useState<WrappedState | null>(null);
  const [step, setStep] = useState<Step>('intro');
  const [suspect, setSuspect] = useState<string | null>(null);
  const [missed, setMissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [musicOn, setMusicOn] = useState(true);
  const [envelopeOpened, setEnvelopeOpened] = useState(false);
  const [openedFinished, setOpenedFinished] = useState(false);
  const [recordingScene, setRecordingScene] = useState(false);
  const player = useRef<JinglePlayer | null>(null);

  useEffect(() => {
    apiRequest<WrappedState>(`/groups/${groupId}/wrapped`)
      .then((state) => {
        setGame(state);
        if (state.finished) {
          setOpenedFinished(true);
          setStep('reveal');
        } else if (state.guesses.length > 0) {
          setStep('clue');
        }
        if (musicOn && !player.current) {
          player.current = createJinglePlayer();
          player.current.start();
        }
      })
      .catch((err) => setError((err as Error).message));
    return () => player.current?.stop();
  }, [groupId]);

  function ensureMusic() {
    if (!musicOn) return;
    if (!player.current) {
      player.current = createJinglePlayer();
      player.current.start();
    } else {
      player.current.resume();
    }
  }

  function toggleMusic() {
    if (musicOn) {
      player.current?.stop();
      player.current = null;
      setMusicOn(false);
    } else {
      setMusicOn(true);
      player.current = createJinglePlayer();
      player.current.start();
    }
  }

  useEffect(() => {
    if (step !== 'letter') return;
    setEnvelopeOpened(false);
    const timer = window.setTimeout(() => setEnvelopeOpened(true), 2100);
    return () => window.clearTimeout(timer);
  }, [step]);

  const letterText = game?.letter || t('wrNoLetter');
  const typed = useTypewriter(letterText, envelopeOpened);

  function clueText(clue: WrappedClue) {
    switch (clue.kind) {
      case 'fact':
        return clue.text;
      case 'messages':
        return tf('wrMessages', { n: clue.value });
      case 'bought':
        return tf('wrBought', { n: clue.value });
      case 'initial':
        return tf('wrInitial', { x: clue.value });
    }
  }

  async function guess() {
    if (!suspect || !game) return;
    setBusy(true);
    setError('');
    try {
      const next = await apiRequest<WrappedState>(`/groups/${groupId}/wrapped/guess`, {
        method: 'POST',
        body: JSON.stringify({ suspectId: suspect }),
      });
      setGame(next);
      setSuspect(null);
      if (next.finished) {
        triggerHaptic(next.correct ? 'success' : 'medium');
        setStep('reveal');
      } else {
        triggerHaptic('error');
        setMissed(true);
        window.setTimeout(() => setMissed(false), 1800);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function giveUp() {
    setBusy(true);
    try {
      const next = await apiRequest<WrappedState>(`/groups/${groupId}/wrapped/give-up`, { method: 'POST' });
      setGame(next);
      setStep('reveal');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function close() {
    player.current?.stop();
    onClose(Boolean(game?.finished));
  }

  const visibleSteps: Step[] = useMemo(() => {
    const base: Step[] = openedFinished ? ['reveal', 'letter'] : ['intro', 'clue', 'reveal', 'letter'];
    if (game?.scene) base.push('scene');
    return base;
  }, [openedFinished, game?.scene]);

  const stepDuration: number | null = useMemo(() => {
    if (!game) return null;
    switch (step) {
      case 'intro':
        return 4500;
      case 'clue':
        return null;
      case 'reveal':
        return 5500;
      case 'letter':
        return Math.min(18000, Math.max(7000, 2100 + letterText.length * 32 + 3500));
      case 'scene':
        return 11500;
    }
  }, [game, step, letterText.length]);

  function handleNext() {
    if (!game) return;
    if (step === 'intro') setStep('clue');
    else if (step === 'reveal') setStep('letter');
    else if (step === 'letter') {
      if (game.scene) setStep('scene');
      else close();
    } else if (step === 'scene') {
      close();
    }
  }

  function handlePrev() {
    if (step === 'clue') setStep('intro');
    else if (step === 'letter') setStep('reveal');
    else if (step === 'scene') setStep('letter');
  }

  const story = useStoryGestures({
    activeKey: game ? step : 'loading',
    durationMs: stepDuration,
    paused: recordingScene,
    canPrev: step === 'clue' || step === 'letter' || step === 'scene',
    canNext: Boolean(game) && step !== 'clue',
    onNext: handleNext,
    onPrev: handlePrev,
    onInteract: ensureMusic,
  });

  const stepIndex = Math.max(0, visibleSteps.indexOf(step));
  const attemptsLeft = game ? game.maxAttempts - game.guesses.length : 0;
  const currentClue = game?.clues[game.clues.length - 1];
  const earlierClues = game?.clues.slice(0, -1) ?? [];

  return (
    <div
      ref={story.containerRef}
      className={`wrapped-overlay ${THEMES[step]}`}
      role="dialog"
      aria-modal="true"
      {...story.gestureHandlers}
    >
      {step === 'intro' && <FallingSnow />}

      <StoryBars
        count={visibleSteps.length}
        activeIndex={stepIndex}
        fillRef={story.fillRef}
        staticActive={stepDuration === null}
      />
      <div className="wrapped-top">
        <span>Santa Wrapped</span>
        <div className="wrapped-top-actions">
          <button
            type="button"
            className="wrapped-close"
            aria-label={musicOn ? t('wrMusicOff') : t('wrMusicOn')}
            onClick={toggleMusic}
          >
            {musicOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          <button type="button" className="wrapped-close" aria-label={t('close')} onClick={close}>
            <X size={18} />
          </button>
        </div>
      </div>

      {!game && (
        <div className="wrapped-slide" style={{ alignItems: 'center' }}>
          {error ? <p>{error}</p> : <span style={{ fontSize: 48 }}>🎁</span>}
        </div>
      )}

      {game && step === 'intro' && (
        <div className="wrapped-slide" key="intro">
          <Marquee>
            <ItsTime base={t('wrItsTimeBase')} char={t('wrItsTimeChar')} />
          </Marquee>
          <Marquee reverse>Santa Wrapped ✦ 2026 ✦</Marquee>
          <span className="wrapped-kicker">01 — The mystery</span>
          <h2 className="wrapped-big">{t('wrIntroTitle')}</h2>
          <p className="wrapped-lead">{t('wrIntroText')}</p>
        </div>
      )}

      {game && step === 'clue' && currentClue && (
        <div className="wrapped-slide" key={`clue-${game.clues.length}`} style={{ justifyContent: 'flex-start' }}>
          <span className="wrapped-kicker">{tf('wrClue', { n: game.clues.length, total: game.totalClues })}</span>

          {earlierClues.map((c, i) => (
            <div key={i} className="sticky-note">
              ✓ {clueText(c)}
            </div>
          ))}

          <div className={`note-paper ${missed ? 'shake' : ''}`}>
            {missed && <span className="miss-stamp">{t('wrMiss')}</span>}
            {currentClue.kind === 'fact' && <small>{t('wrFactPrefix')}</small>}
            {clueText(currentClue)}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 600 }}>
            <span>{t('wrSuspects')}</span>
            <span>{tf('wrAttemptsLeft', { n: attemptsLeft })}</span>
          </div>
          <div className="wrapped-suspects">
            {game.candidates.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`wrapped-suspect ${suspect === c.id ? 'selected' : ''}`}
                disabled={game.guesses.includes(c.id) || busy}
                onClick={() => {
                  triggerHaptic('select');
                  setSuspect(c.id);
                }}
              >
                <img src={c.avatarUrl} alt="" />
                <span>{c.name}</span>
              </button>
            ))}
          </div>

          {error && <p style={{ margin: 0, color: '#fecaca' }}>{error}</p>}
          <button type="button" className="wrapped-btn" disabled={!suspect || busy} onClick={guess}>
            {t('wrGuess')}
          </button>
          <button type="button" className="wrapped-btn ghost" disabled={busy} onClick={giveUp}>
            {t('wrGiveUp')}
          </button>
        </div>
      )}

      {game?.santa && step === 'reveal' && (
        <>
          <Confetti />
          <div className="wrapped-slide" key="reveal" style={{ textAlign: 'center' }}>
            <span className="wrapped-kicker">03 — The big reveal</span>
            <h2 className="wrapped-big" style={{ fontSize: 24 }}>
              {t('wrRevealTitle')}
            </h2>
            <img className="wrapped-avatar" src={game.santa.avatarUrl} alt={game.santa.name} />
            <h2
              className="reveal-name"
              style={{ fontSize: game.santa.name.length > 18 ? 26 : game.santa.name.length > 10 ? 34 : 44 }}
            >
              {game.santa.name}!
            </h2>
            <p className="wrapped-lead" style={{ opacity: 1 }}>
              {game.solved ? tf('wrSolvedIn', { n: game.guesses.length }) : t('wrNotSolved')}
            </p>
            <Marquee className="strip">{t('wrStrip')} ✦ New Year ✦ New start ✦</Marquee>
          </div>
        </>
      )}

      {game?.santa && step === 'letter' && (
        <div className="wrapped-slide" key="letter">
          <span className="wrapped-kicker" style={{ color: '#fde68a' }}>
            04 — {t('wrLetterTitle')}
          </span>

          {!envelopeOpened ? (
            <div className="envelope-stage">
              <div className="envelope">
                <div className="envelope-back" />
                <div className="envelope-paper">{game.santa.name} ✦</div>
                <div className="envelope-pocket" />
                <div className="envelope-flap" />
                <div className="envelope-seal">❄</div>
              </div>
            </div>
          ) : (
            <>
              <div style={{ position: 'relative' }}>
                <span className="paper-star" style={{ left: -12, top: -26 }}>
                  ✶
                </span>
                <div
                  className="letter-sheet"
                  data-no-story={!typed.done ? 'true' : undefined}
                  onClick={typed.finish}
                  role="presentation"
                >
                  {typed.visible}
                  {!typed.done && <span className="caret" />}
                  {typed.done && <div className="letter-sign">— {game.santa.name} 🎅</div>}
                </div>
                <span className="paper-star" style={{ right: -8, bottom: -24, color: '#e2342b', fontSize: 38 }}>
                  ✶
                </span>
              </div>
              {!typed.done && (
                <p style={{ margin: 0, textAlign: 'center', fontSize: 13, opacity: 0.85 }}>{t('wrTapToFinish')}</p>
              )}
            </>
          )}
        </div>
      )}

      {game?.scene && step === 'scene' && (
        <div className="wrapped-slide" key="scene" style={{ justifyContent: 'flex-start' }}>
          <span className="wrapped-kicker">05 — {t('sceneKicker')}</span>
          <GiftScene
            scene={game.scene}
            musicOn={musicOn}
            onRecordingChange={setRecordingScene}
            onReplay={story.reset}
          />
        </div>
      )}
    </div>
  );
}
