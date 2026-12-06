// «Jingle Bells» (Пирпонт, 1857 — общественное достояние), сыгранная через Web Audio.
// Никаких аудиофайлов: колокольчик собирается из двух синусов с быстрым затуханием.

const NOTE_HZ: Record<string, number> = {
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  G4: 392.0,
};

// [нота, длительность в четвертях]
const CHORUS: Array<[string, number]> = [
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
  ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
  ['E5', 1], ['D5', 1], ['D5', 1], ['E5', 1],
  ['D5', 2], ['G5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
  ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
  ['G5', 1], ['G5', 1], ['F5', 1], ['D5', 1],
  ['C5', 4],
];

const BEAT = 0.26; // секунды на четверть — весело, но не суетливо

export interface JinglePlayer {
  start(): void;
  resume(): void;
  stop(): void;
  // звук в виде потока — чтобы записать его в видео вместе с картинкой
  stream(): MediaStream | null;
}

export function createJinglePlayer(): JinglePlayer {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let recorderOut: MediaStreamAudioDestinationNode | null = null;
  let timer: number | undefined;

  function bell(freq: number, at: number, length: number) {
    if (!ctx || !master) return;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.35, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(0.25, length * 1.4));
    gain.connect(master);

    for (const [mult, type] of [
      [1, 'sine'],
      [2.01, 'triangle'],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * mult;
      osc.connect(gain);
      osc.start(at);
      osc.stop(at + length * 1.5 + 0.1);
    }
  }

  function scheduleLoop() {
    if (!ctx) return;
    let t = ctx.currentTime + 0.05;
    for (const [note, beats] of CHORUS) {
      bell(NOTE_HZ[note], t, beats * BEAT);
      t += beats * BEAT;
    }
    const total = CHORUS.reduce((sum, [, beats]) => sum + beats, 0) * BEAT;
    timer = window.setTimeout(scheduleLoop, (total + 0.6) * 1000);
  }

  return {
    start() {
      if (ctx) return;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.18;
      master.connect(ctx.destination);
      scheduleLoop();
    },
    resume() {
      if (ctx?.state === 'suspended') {
        void ctx.resume();
      }
    },
    stop() {
      window.clearTimeout(timer);
      void ctx?.close();
      ctx = null;
      master = null;
      recorderOut = null;
    },
    stream() {
      if (!ctx || !master) return null;
      if (!recorderOut) {
        recorderOut = ctx.createMediaStreamDestination();
        master.connect(recorderOut);
      }
      return recorderOut.stream;
    },
  };
}
