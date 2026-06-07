const DEFAULT_MASTER_VOLUME = 0.82;
const DEFAULT_SFX_VOLUME = 0.9;

function getAudioContextCtor() {
  if (typeof window === "undefined") {
    return null;
  }
  return window.AudioContext || window.webkitAudioContext || null;
}

function now(audioContext) {
  return audioContext ? audioContext.currentTime : 0;
}

function safeSetParam(param, value, atTime) {
  if (!param) {
    return;
  }
  param.cancelScheduledValues(atTime);
  param.setValueAtTime(value, atTime);
}

function rampParam(param, value, atTime, mode = "linear") {
  if (!param) {
    return;
  }
  if (mode === "exponential") {
    param.exponentialRampToValueAtTime(Math.max(0.0001, value), atTime);
    return;
  }
  param.linearRampToValueAtTime(value, atTime);
}

function createOscillatorCue(audioContext, destination, cue) {
  const start = now(audioContext);
  const output = audioContext.createGain();
  const oscillator = audioContext.createOscillator();

  oscillator.type = cue.type || "sine";
  oscillator.frequency.setValueAtTime(cue.frequency, start);
  if (cue.endFrequency) {
    rampParam(oscillator.frequency, cue.endFrequency, start + cue.duration, cue.frequencyRamp || "linear");
  }

  safeSetParam(output.gain, 0.0001, start);
  rampParam(output.gain, cue.gain, start + cue.attack);
  rampParam(output.gain, 0.0001, start + cue.duration, cue.releaseRamp || "exponential");

  oscillator.connect(output);
  output.connect(destination);
  oscillator.start(start);
  oscillator.stop(start + cue.duration + 0.04);
}

function createNoiseCue(audioContext, destination, cue) {
  const start = now(audioContext);
  const length = Math.max(1, Math.floor(audioContext.sampleRate * cue.duration));
  const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
  const data = buffer.getChannelData(0);

  for (let index = 0; index < length; index += 1) {
    const envelope = 1 - index / length;
    data[index] = (Math.random() * 2 - 1) * envelope;
  }

  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const output = audioContext.createGain();

  source.buffer = buffer;
  filter.type = cue.filterType || "bandpass";
  filter.frequency.setValueAtTime(cue.frequency, start);
  filter.Q.setValueAtTime(cue.q || 0.9, start);
  output.gain.setValueAtTime(cue.gain, start);
  rampParam(output.gain, 0.0001, start + cue.duration, "exponential");

  source.connect(filter);
  filter.connect(output);
  output.connect(destination);
  source.start(start);
  source.stop(start + cue.duration + 0.04);
}

function clamp01(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

export function createAudioController(options = {}) {
  let audioContext = null;
  let masterGain = null;
  let sfxGain = null;
  let recordingDestination = null;
  let muted = Boolean(options.muted);
  let masterVolume = clamp01(options.masterVolume ?? DEFAULT_MASTER_VOLUME);
  let sfxVolume = clamp01(options.sfxVolume ?? DEFAULT_SFX_VOLUME);

  function ensureContext() {
    if (audioContext) {
      return audioContext;
    }

    const AudioContextCtor = getAudioContextCtor();
    if (!AudioContextCtor) {
      return null;
    }

    audioContext = new AudioContextCtor();
    masterGain = audioContext.createGain();
    sfxGain = audioContext.createGain();
    sfxGain.connect(masterGain);
    masterGain.connect(audioContext.destination);
    recordingDestination = audioContext.createMediaStreamDestination();
    masterGain.connect(recordingDestination);
    if (typeof window !== "undefined") {
      window.__GAME_AUDIO_STREAM__ = recordingDestination.stream;
    }
    applyVolumes();
    return audioContext;
  }

  function applyVolumes() {
    if (!audioContext || !masterGain || !sfxGain) {
      return;
    }
    const atTime = now(audioContext);
    masterGain.gain.setTargetAtTime(muted ? 0 : masterVolume, atTime, 0.015);
    sfxGain.gain.setTargetAtTime(sfxVolume, atTime, 0.015);
  }

  async function unlockAudio() {
    const context = ensureContext();
    if (!context) {
      return false;
    }
    if (context.state === "suspended") {
      await context.resume();
    }
    return context.state === "running";
  }

  function playCue(cueName, intensity = 1) {
    const context = ensureContext();
    if (!context || muted) {
      return false;
    }
    if (context.state === "suspended") {
      context.resume().catch(() => {});
    }

    const amount = Math.max(0.2, Math.min(1.6, intensity));
    const target = sfxGain || context.destination;

    switch (cueName) {
      case "collision":
        createOscillatorCue(context, target, {
          type: "triangle",
          frequency: 170 * amount,
          endFrequency: 68,
          gain: 0.18 * amount,
          attack: 0.004,
          duration: 0.12,
          frequencyRamp: "exponential",
        });
        createNoiseCue(context, target, {
          frequency: 620,
          gain: 0.08 * amount,
          duration: 0.07,
        });
        return true;
      case "skill":
        createOscillatorCue(context, target, {
          type: "sawtooth",
          frequency: 330,
          endFrequency: 620,
          gain: 0.14 * amount,
          attack: 0.012,
          duration: 0.24,
        });
        return true;
      case "empowered-skill":
        createOscillatorCue(context, target, {
          type: "square",
          frequency: 210,
          endFrequency: 880,
          gain: 0.16 * amount,
          attack: 0.008,
          duration: 0.34,
        });
        createOscillatorCue(context, target, {
          type: "sine",
          frequency: 660,
          endFrequency: 1320,
          gain: 0.11 * amount,
          attack: 0.02,
          duration: 0.4,
        });
        return true;
      case "blink":
        createOscillatorCue(context, target, {
          type: "triangle",
          frequency: 740,
          endFrequency: 1480,
          gain: 0.13 * amount,
          attack: 0.004,
          duration: 0.18,
        });
        createNoiseCue(context, target, {
          filterType: "highpass",
          frequency: 1800,
          q: 1.1,
          gain: 0.06 * amount,
          duration: 0.09,
        });
        return true;
      case "poison":
        createOscillatorCue(context, target, {
          type: "sine",
          frequency: 220,
          endFrequency: 150,
          gain: 0.11 * amount,
          attack: 0.03,
          duration: 0.36,
          frequencyRamp: "exponential",
        });
        createNoiseCue(context, target, {
          filterType: "bandpass",
          frequency: 520,
          q: 1.8,
          gain: 0.07 * amount,
          duration: 0.28,
        });
        return true;
      case "wall-slam":
        createOscillatorCue(context, target, {
          type: "square",
          frequency: 96 * amount,
          endFrequency: 42,
          gain: 0.24 * amount,
          attack: 0.003,
          duration: 0.2,
          frequencyRamp: "exponential",
        });
        createNoiseCue(context, target, {
          filterType: "lowpass",
          frequency: 240,
          q: 0.7,
          gain: 0.12 * amount,
          duration: 0.16,
        });
        return true;
      case "end":
        createOscillatorCue(context, target, {
          type: "sine",
          frequency: 392,
          endFrequency: 784,
          gain: 0.16 * amount,
          attack: 0.03,
          duration: 0.56,
        });
        createOscillatorCue(context, target, {
          type: "triangle",
          frequency: 196,
          endFrequency: 392,
          gain: 0.12 * amount,
          attack: 0.04,
          duration: 0.62,
        });
        return true;
      default:
        return false;
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    applyVolumes();
  }

  function setVolume(nextVolumes = {}) {
    if (typeof nextVolumes === "number") {
      masterVolume = clamp01(nextVolumes);
    } else {
      masterVolume = clamp01(nextVolumes.master ?? nextVolumes.masterVolume ?? masterVolume);
      sfxVolume = clamp01(nextVolumes.sfx ?? nextVolumes.sfxVolume ?? sfxVolume);
    }
    applyVolumes();
  }

  function dispose() {
    const context = audioContext;
    if (masterGain) {
      masterGain.disconnect();
    }
    if (typeof window !== "undefined" && window.__GAME_AUDIO_STREAM__ === recordingDestination?.stream) {
      window.__GAME_AUDIO_STREAM__ = null;
    }
    audioContext = null;
    masterGain = null;
    sfxGain = null;
    recordingDestination = null;
    if (context && context.state !== "closed") {
      context.close().catch(() => {});
    }
  }

  return {
    init: ensureContext,
    unlockAudio,
    playCue,
    playCollision: (intensity) => playCue("collision", intensity),
    playSkill: (intensity) => playCue("skill", intensity),
    playEmpoweredSkill: (intensity) => playCue("empowered-skill", intensity),
    playBlink: (intensity) => playCue("blink", intensity),
    playPoison: (intensity) => playCue("poison", intensity),
    playWallSlam: (intensity) => playCue("wall-slam", intensity),
    playEnd: (intensity) => playCue("end", intensity),
    setMuted,
    setVolume,
    dispose,
    get muted() {
      return muted;
    },
  };
}

export function createAudio(options = {}) {
  return createAudioController(options);
}

export const audio = createAudioController();

export function initAudio() {
  return audio.init();
}

export function unlockAudio() {
  return audio.unlockAudio();
}

export function playCue(cueName, intensity) {
  return audio.playCue(cueName, intensity);
}

export function playCollision(intensity) {
  return audio.playCollision(intensity);
}

export function playSkill(intensity) {
  return audio.playSkill(intensity);
}

export function playEmpoweredSkill(intensity) {
  return audio.playEmpoweredSkill(intensity);
}

export function playBlink(intensity) {
  return audio.playBlink(intensity);
}

export function playPoison(intensity) {
  return audio.playPoison(intensity);
}

export function playWallSlam(intensity) {
  return audio.playWallSlam(intensity);
}

export function playEnd(intensity) {
  return audio.playEnd(intensity);
}

export function setMuted(muted) {
  audio.setMuted(muted);
}

export function setVolume(volume) {
  audio.setVolume(volume);
}

export function disposeAudio() {
  audio.dispose();
}
