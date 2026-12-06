import { useEffect, useMemo, useState } from 'react';
import { Share2, X } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useI18n, type TranslationKeys } from '../../lib/i18n';
import { triggerHaptic } from '../../lib/telegram';
import type { GroupWrappedStats } from '../../types';
import { Confetti, Marquee } from './SantaWrapped';
import { StoryBars, useStoryGestures } from './storyUtils';
import { renderGroupWrappedImage } from './wrappedImage';

const AWARD_ICONS: Record<string, string> = {
  sherlock: '🕵️',
  disguise: '🥷',
  fastest: '⚡',
  chatty: '💬',
  poet: '✍️',
};

interface GroupWrappedProps {
  groupId: string;
  groupName: string;
  onClose: () => void;
}

export function GroupWrapped({ groupId, groupName, onClose }: GroupWrappedProps) {
  const { t, tf } = useI18n();
  const [stats, setStats] = useState<GroupWrappedStats | null>(null);
  const [error, setError] = useState('');
  const [slide, setSlide] = useState(0);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    apiRequest<GroupWrappedStats>(`/groups/${groupId}/summary`)
      .then(setStats)
      .catch((err) => setError((err as Error).message));
  }, [groupId]);

  const slides = stats ? (stats.awards.length ? 3 : 2) : 1;

  const slideDuration = useMemo(() => {
    if (!stats) return null;
    if (slide === 0) return 5000;
    if (slide === 1) return 5500;
    return Math.min(11000, Math.max(6000, stats.awards.length * 2000 + 3000));
  }, [stats, slide]);

  async function share() {
    if (!stats || sharing) return;
    setSharing(true);
    triggerHaptic('light');
    try {
      const awardDesc: Record<string, string> = {};
      for (const a of stats.awards) {
        awardDesc[a.code] = t(`award_${a.code}` as TranslationKeys);
      }
      const blob = await renderGroupWrappedImage(stats, slide, {
        title: tf('gwTitle', { name: groupName }),
        strip: t('wrStrip'),
        gifts: t('gwGifts'),
        messages: t('gwMessages'),
        solved: t('gwSolved'),
        letters: t('gwLetters'),
        thanks: t('gwThanks'),
        awardsTitle: t('gwAwards'),
        awardDesc,
      });
      const file = new File([blob], 'group-wrapped.png', { type: 'image/png' });

      const triggerDownload = () => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      };

      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: groupName });
          triggerHaptic('success');
        } catch (err) {
          if ((err as Error).name !== 'AbortError') {
            triggerDownload();
          }
        }
      } else {
        triggerDownload();
        triggerHaptic('success');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSharing(false);
    }
  }

  const story = useStoryGestures({
    activeKey: stats ? `s-${slide}` : 'loading',
    durationMs: slideDuration,
    paused: sharing,
    canPrev: slide > 0,
    canNext: Boolean(stats),
    onNext: () => (slide < slides - 1 ? setSlide(slide + 1) : onClose()),
    onPrev: () => setSlide((s) => Math.max(0, s - 1)),
  });

  return (
    <div
      ref={story.containerRef}
      className={`wrapped-overlay ${['red', 'cream', 'green'][slide]}`}
      role="dialog"
      aria-modal="true"
      {...story.gestureHandlers}
    >
      <StoryBars count={slides} activeIndex={slide} fillRef={story.fillRef} staticActive={!stats} />
      <div className="wrapped-top">
        <span>Group Wrapped</span>
        <button type="button" className="wrapped-close" aria-label={t('close')} onClick={onClose}>
          <X size={18} />
        </button>
      </div>

      {!stats && <div className="wrapped-slide">{error || '🎄'}</div>}

      {stats && slide === 0 && (
        <>
          <Confetti count={30} />
          <div className="wrapped-slide" key="s0">
            <Marquee className="strip">Group Wrapped ✦ {t('wrStrip')} ✦</Marquee>
            <span className="wrapped-kicker">{tf('gwTitle', { name: groupName })}</span>
            <div className="wrapped-stat">
              <strong>{stats.received || stats.gifts}</strong>
              <span>{t('gwGifts')}</span>
            </div>
            <div className="wrapped-stat">
              <strong>{stats.messages}</strong>
              <span>{t('gwMessages')}</span>
            </div>
            <div className="wrapped-stat">
              <strong>{stats.letters}</strong>
              <span>{t('gwLetters')}</span>
            </div>
            <button type="button" className="wrapped-btn ghost" disabled={sharing} onClick={() => void share()}>
              <Share2 size={15} style={{ verticalAlign: 'middle' }} /> {t('gwShare')}
            </button>
          </div>
        </>
      )}

      {stats && slide === 1 && (
        <div className="wrapped-slide" key="s1">
          <span className="wrapped-kicker">Detective mode</span>
          <h2 className="wrapped-big" style={{ color: 'var(--xmas-red)' }}>
            {t('wrStrip')}!
          </h2>
          <div className="wrapped-stat">
            <strong>
              {stats.solved}/{stats.played || stats.gifts}
            </strong>
            <span>{t('gwSolved')}</span>
          </div>
          <div className="wrapped-stat">
            <strong>{stats.thanks}</strong>
            <span>{t('gwThanks')}</span>
          </div>
          <button type="button" className="wrapped-btn ghost" onClick={() => void share()}>
            <Share2 size={15} style={{ verticalAlign: 'middle' }} /> {t('gwShare')}
          </button>
        </div>
      )}

      {stats && slide === 2 && (
        <div className="wrapped-slide" key="s2">
          <span className="wrapped-kicker">🏆 {t('gwAwards')}</span>
          {stats.awards.map((award) => (
            <div key={award.code} className="wrapped-award">
              <span style={{ fontSize: 28 }}>{AWARD_ICONS[award.code]}</span>
              <div>
                <div style={{ fontWeight: 700 }}>{award.people.map((p) => p.name).join(', ')}</div>
                <div style={{ fontSize: 13, opacity: 0.85 }}>{t(`award_${award.code}` as TranslationKeys)}</div>
              </div>
            </div>
          ))}
          <button type="button" className="wrapped-btn ghost" onClick={() => void share()}>
            <Share2 size={15} style={{ verticalAlign: 'middle' }} /> {t('gwShare')}
          </button>
        </div>
      )}
    </div>
  );
}
