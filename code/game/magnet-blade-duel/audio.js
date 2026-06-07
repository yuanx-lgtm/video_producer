const SFX = {
  capture: { frequency: 660, end: 980, type: "triangle", gain: 0.05, duration: 0.12 },
  wall: { frequency: 160, end: 95, type: "sine", gain: 0.035, duration: 0.09 },
  collide: { frequency: 240, end: 120, type: "square", gain: 0.04, duration: 0.1 },
  hit: { frequency: 520, end: 170, type: "sawtooth", gain: 0.055, duration: 0.15 },
  block: { frequency: 920, end: 460, type: "triangle", gain: 0.058, duration: 0.18 },
  heavy: { frequency: 180, end: 72, type: "square", gain: 0.072, duration: 0.2 },
  seek: { frequency: 860, end: 1240, type: "triangle", gain: 0.045, duration: 0.14 },
  rupture: { frequency: 1100, end: 180, type: "sawtooth", gain: 0.075, duration: 0.22 },
  shatter: { frequency: 780, end: 1320, type: "triangle", gain: 0.038, duration: 0.16 },
  end: { frequency: 330, end: 660, type: "sine", gain: 0.07, duration: 0.38 },
};

export function createGameAudio() {
  let context = null;
  let master = null;
  let recordingDestination = null;
  let enabled = true;
  let unlocked = false;
  const lastPlayed = new Map();

  function ensureContext() {
    if (!enabled || context) return context;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      enabled = false;
      return null;
    }
    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = 0.72;
    master.connect(context.destination);
    recordingDestination = context.createMediaStreamDestination();
    master.connect(recordingDestination);
    if (typeof window !== "undefined") {
      window.__GAME_AUDIO_STREAM__ = recordingDestination.stream;
    }
    return context;
  }

  async function initialize() {
    const ctx = ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === "suspended") await ctx.resume();
      unlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  function playSfx(name, options = {}) {
    const cue = SFX[name];
    const ctx = ensureContext();
    if (!ctx || !cue) return;
    const now = ctx.currentTime;
    const minGap = options.minGap ?? 0.045;
    if ((lastPlayed.get(name) ?? -1) + minGap > now) return;
    lastPlayed.set(name, now);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = cue.type;
    osc.frequency.setValueAtTime(cue.frequency * (options.pitch ?? 1), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, cue.end * (options.pitch ?? 1)), now + cue.duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime((options.gain ?? 1) * cue.gain, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + cue.duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + cue.duration + 0.02);
  }

  return {
    initialize,
    playSfx,
    isUnlocked: () => unlocked,
    setMuted(muted) {
      enabled = !muted;
      if (master) master.gain.value = muted ? 0 : 0.72;
    },
  };
}
