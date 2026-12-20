// Web Audio API synthesized chimes + bundled voice notifications

export const CHIME_TONES = [
  { id: 'bell', zh: '清脆钟声', en: 'Crystal Bell' },
  { id: 'chime', zh: '双音和弦', en: 'Dual Chime' },
  { id: 'drop', zh: '水滴回响', en: 'Crema Drop' },
  { id: 'warm', zh: '暖木共鸣', en: 'Warm Wood' },
  { id: 'pulse', zh: '极简短音', en: 'Minimal Pulse' },
  { id: 'voice1', zh: '语音 1 · Your coffee is ready', en: 'Voice 1 · Your coffee is ready', file: './assets/voice_ready_1.mp3' },
  { id: 'voice2', zh: '语音 2 · Your coffee is ready', en: 'Voice 2 · Your coffee is ready', file: './assets/voice_ready_2.mp3' },
  { id: 'voice3', zh: '语音 3 · Your coffee is ready', en: 'Voice 3 · Your coffee is ready', file: './assets/voice_ready_3.mp3' },
];

let currentVoice = null;
let audioCtx = null;
let warmScheduled = false;
let warmEnabled = () => true;
let resumeInTick = false;

export function prepareAudio() {
  if (typeof window === 'undefined') return false;
  if (audioCtx && audioCtx.state !== 'closed') return true;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return false;
  try {
    audioCtx = new AudioCtor();
    return true;
  } catch {
    audioCtx = null;
    return false;
  }
}

export function scheduleAudioWarm(enabled = () => true) {
  if (typeof window === 'undefined') return;
  if (audioCtx && audioCtx.state !== 'closed') return;
  warmEnabled = typeof enabled === 'function' ? enabled : () => true;
  if (warmScheduled) return;
  warmScheduled = true;

  const runWarm = () => {
    warmScheduled = false;
    if (!warmEnabled()) return;
    prepareAudio();
  };

  const scheduleIdle = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(runWarm, { timeout: 1000 });
    } else {
      setTimeout(runWarm, 0);
    }
  };

  if (typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(scheduleIdle);
  } else {
    scheduleIdle();
  }
}

export function unlockAudio(enabled = () => true) {
  if (typeof window === 'undefined') return false;
  if (!audioCtx || audioCtx.state === 'closed') {
    scheduleAudioWarm(enabled);
    return false;
  }
  if (audioCtx.state === 'running') return true;
  if (!resumeInTick && typeof audioCtx.resume === 'function') {
    resumeInTick = true;
    Promise.resolve().then(() => {
      resumeInTick = false;
    });
    try {
      Promise.resolve(audioCtx.resume()).catch(() => {});
    } catch {}
  }
  return audioCtx.state === 'running';
}

function getContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    if (!prepareAudio()) return null;
  }
  if (audioCtx.state !== 'running') {
    unlockAudio();
  }
  return audioCtx;
}

function scheduleNote(ctx, freq, startOffset, duration, type = 'sine', peak = 0.22, slideTo = null) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playChime(tone = 'bell') {
  try {
    const preset = CHIME_TONES.find((item) => item.id === tone);
    if (preset?.file) {
      if (typeof Audio === 'undefined') return false;
      if (currentVoice) {
        try {
          currentVoice.pause();
          currentVoice.currentTime = 0;
        } catch {}
      }
      const clip = new Audio(preset.file);
      clip.preload = 'auto';
      currentVoice = clip;
      const p = clip.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
      return true;
    }
    const ctx = getContext();
    if (!ctx) return false;
    switch (tone) {
      case 'chime':
        scheduleNote(ctx, 659.25, 0, 0.42, 'sine', 0.18);
        scheduleNote(ctx, 987.77, 0.12, 0.55, 'sine', 0.2);
        scheduleNote(ctx, 1318.51, 0.24, 0.65, 'triangle', 0.12);
        break;
      case 'drop':
        scheduleNote(ctx, 520, 0, 0.22, 'sine', 0.22, 1040);
        scheduleNote(ctx, 880, 0.16, 0.4, 'sine', 0.14);
        break;
      case 'warm':
        scheduleNote(ctx, 392.0, 0, 0.35, 'triangle', 0.2);
        scheduleNote(ctx, 523.25, 0.14, 0.48, 'sine', 0.2);
        break;
      case 'pulse':
        scheduleNote(ctx, 880, 0, 0.14, 'sine', 0.18);
        scheduleNote(ctx, 880, 0.18, 0.14, 'sine', 0.15);
        break;
      case 'bell':
      default:
        scheduleNote(ctx, 1046.5, 0, 0.72, 'sine', 0.2);
        scheduleNote(ctx, 2093.0, 0, 0.45, 'sine', 0.08);
        break;
    }
    return true;
  } catch {
    return false;
  }
}

export function playFirstDropTone() {
  try {
    const ctx = getContext();
    if (!ctx) return false;
    scheduleNote(ctx, 440, 0, 0.14, 'sine', 0.11, 780);
    return true;
  } catch {
    return false;
  }
}
