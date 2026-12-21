/*
 * Browser host shim for Schwung / Ableton Move so the real unmodified
 * src/ui.js and src/chords.mjs run directly in the browser with Web Audio,
 * a 128x64 OLED canvas, persistent localStorage files, and live LED events.
 */

const SET_ID = '6b99d1a6-371b-420e-9684-ae71874b8697';
const STORAGE_PREFIX = 'bloom-host:';
const OLED_W = 128;
const OLED_H = 64;
const OLED_SCALE = 4;

// Ableton Move LED palette approximations for Bloom's four themes (Ocean, Moonlight, Sunset, Classic).
export const MOVE_PALETTE = {
  0: null,
  3: '#20c997',    // Classic major (green/teal)
  4: '#f6b73c',    // Sunset violet (amber)
  5: '#ff7a45',    // Sunset major (coral/orange)
  14: '#2de0cf',   // Ocean major (aqua)
  15: '#4f7cff',   // Classic minor (blue)
  16: '#29a9ff',   // Ocean violet / Moonlight held (azure)
  17: '#4a63ff',   // Ocean minor (indigo/blue)
  18: '#ff5c9a',   // Sunset clash (magenta-rose)
  19: '#9d6dff',   // Classic violet
  24: '#ff5f8f',   // Ocean clash / Sunset minor (rose)
  65: '#ff5c77',   // Classic clash (rose-red)
  66: '#8f3045',   // Classic dim clash
  68: '#185443',   // Classic dim major
  71: '#7c5d22',   // Sunset dim violet
  72: '#463414',   // Sunset vdim violet
  74: '#6e341c',   // Sunset dim major / Moonlight dclash
  92: '#135752',   // Ocean dim major
  94: '#1e326e',   // Classic dim minor
  95: '#165380',   // Ocean dim violet / mem
  96: '#0f2d47',   // Ocean vdim violet
  98: '#232e70',   // Ocean dim minor
  100: '#6b2441',  // Sunset dim clash
  101: '#4a327a',  // Classic dim violet
  102: '#2d1e4a',  // Classic vdim violet
  112: '#6e2840',  // Ocean dim clash / Sunset dim minor
  118: '#8f9cb5',  // Light grey / Moonlight minor
  119: '#596275',  // Mid grey
  120: '#f5f9ff',  // Bright white
  123: '#4a5263',  // Moonlight dim major
  124: '#323846',  // Dark grey / memSlot
  126: '#d4ff6b',  // Classic held
  127: '#ff3b5c'   // Record red
};

function defaultFiles() {
  return {
    '/data/UserData/schwung/active_set.txt': `${SET_ID}\nSet 1\n`,
    [`/data/UserData/UserLibrary/Sets/${SET_ID}/Set 1/Song.abl`]:
      '{"midiInputMode": "auto"},{"midiInputMode": [2]},{"midiInputMode": "auto"},{"midiInputMode": "auto"}',
    '/data/UserData/settings/Settings.json': JSON.stringify({ isUsingCountIn: false })
  };
}

function createVirtualFS() {
  const defaults = defaultFiles();
  const read = path => {
    try {
      const saved = localStorage.getItem(STORAGE_PREFIX + path);
      if (saved !== null) return saved;
    } catch {
      // Ignore storage errors in restricted environments.
    }
    return defaults[path] ?? null;
  };
  const write = (path, content) => {
    try {
      localStorage.setItem(STORAGE_PREFIX + path, content);
      return true;
    } catch {
      return false;
    }
  };
  return { read, write };
}

class BloomSynth {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.filter = null;
    this.voices = new Map();
    this.muted = false;
    this.volume = 0.78;
    this.onAudioStateChange = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 2800;
      this.filter.Q.value = 0.7;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;

      // Gentle safety limiter so stacked chords stay dynamic without clipping.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -8;
      comp.knee.value = 12;
      comp.ratio.value = 2.5;
      comp.attack.value = 0.008;
      comp.release.value = 0.14;

      this.filter.connect(comp);
      comp.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().then(() => this.onAudioStateChange?.(this.ctx.state)).catch(() => {});
    }
    this.onAudioStateChange?.(this.ctx.state);
    return this.ctx;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
  }

  midiToFreq(note) {
    return 440 * Math.pow(2, (note - 69) / 12);
  }

  noteOn(ch, note, vel) {
    const ctx = this.ensureContext();
    if (!ctx || vel <= 0) return;

    const key = `${ch}:${note}`;
    this.noteOff(ch, note);

    const now = ctx.currentTime;
    const freq = this.midiToFreq(note);
    const amp = Math.pow(vel / 127, 1.85);
    const isBass = ch === 1 || note < 46;

    const gain = ctx.createGain();
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc2Gain = ctx.createGain();

    if (isBass) {
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 0.5, now);
      osc2Gain.gain.value = 0.42;

      const peak = 0.28 * amp;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(peak * 0.72, now + 0.22);
    } else {
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(freq, now);
      osc2.detune.value = 5;
      osc2Gain.gain.value = 0.085;

      const peak = 0.145 * amp;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.016);
      gain.gain.exponentialRampToValueAtTime(peak * 0.58, now + 0.35);
    }

    osc1.connect(gain);
    osc2.connect(osc2Gain);
    osc2Gain.connect(gain);
    gain.connect(this.filter);

    osc1.start(now);
    osc2.start(now);

    this.voices.set(key, { osc1, osc2, gain });
  }

  noteOff(ch, note) {
    const key = `${ch}:${note}`;
    const v = this.voices.get(key);
    if (!v || !this.ctx) return;
    this.voices.delete(key);

    const now = this.ctx.currentTime;
    const g = v.gain.gain;
    try {
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.exponentialRampToValueAtTime(0.0001, now + 0.18);
      v.osc1.stop(now + 0.2);
      v.osc2.stop(now + 0.2);
    } catch {
      // Voice may already be stopped.
    }
  }

  allNotesOff() {
    for (const key of [...this.voices.keys()]) {
      const [ch, note] = key.split(':').map(Number);
      this.noteOff(ch, note);
    }
  }
}

export function createBloomHost({ canvas, onPadLED, onButtonLED, onStateChange, onAudioStateChange, onExit }) {
  const fs = createVirtualFS();
  const synth = new BloomSynth();
  synth.onAudioStateChange = onAudioStateChange;

  canvas.width = OLED_W * OLED_SCALE;
  canvas.height = OLED_H * OLED_SCALE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  let isBigFont = false;
  let lastVolumeOwned = 0;

  const move = {
    playing: false,
    armed: false,
    selected: 2, // Default to Track 3 (Bloom chord track)
    key: 0,      // C
    scale: 'Major',
    tempo: 120,
    startedAt: 0,
    trackMuted: [false, false, false, false]
  };

  function emitState() {
    onStateChange?.({ ...move, activeVoices: synth.voices.size });
  }

  function applyFont() {
    if (isBigFont) {
      ctx.font = `700 ${20 * OLED_SCALE}px "VT323", "Silkscreen", monospace`;
    } else {
      ctx.font = `400 ${9 * OLED_SCALE}px "VT323", "Courier New", monospace`;
    }
    ctx.textBaseline = 'top';
  }

  function measureText(text) {
    if (!text) return 0;
    return text.length * (isBigFont ? 12 : 5);
  }

  const hostBridge = {
    leds: new Map(),
    buttons: new Map(),
    setLED(note, color) {
      this.leds.set(note, color);
      onPadLED?.(note, color);
    },
    setButtonLED(cc, color) {
      this.buttons.set(cc, color);
      onButtonLED?.(cc, color);
    },
    invalidateLedCache() {
      this.leds.clear();
      this.buttons.clear();
    },
    announce() {
      // Optional accessibility hook; UI updates happen on OLED canvas.
    }
  };

  globalThis.__bloomHost = hostBridge;

  // Schwung host globals required by src/ui.js
  globalThis.move_midi_inject_to_move = pkt => {
    const cable = pkt[0] >> 4;
    const status = pkt[1] & 0xf0;
    const ch = pkt[1] & 0x0f;
    const d1 = pkt[2];
    const d2 = pkt[3];

    if (cable === 2) {
      if (status === 0x90 && d2 > 0) synth.noteOn(ch, d1, d2);
      else if (status === 0x80 || (status === 0x90 && d2 === 0)) synth.noteOff(ch, d1);
      return;
    }

    // Cable 0: injected hardware button presses (track select, Play, Record, Mute)
    if (status === 0xb0 && d2 === 127) {
      if (d1 >= 40 && d1 <= 43) {
        move.selected = 43 - d1;
        emitState();
      } else if (d1 === 85) {
        // Play toggles transport
        if (move.playing) {
          move.playing = false;
          move.armed = false;
        } else {
          move.playing = true;
          move.startedAt = Date.now();
        }
        emitState();
      } else if (d1 === 86) {
        if (move.armed) {
          move.armed = false;
        } else if (!move.playing) {
          move.playing = true;
          move.startedAt = Date.now();
          move.armed = true;
        } else {
          move.armed = true;
        }
        emitState();
      }
    }
  };

  globalThis.move_midi_external_send = pkt => {
    const status = pkt[1] & 0xf0;
    const ch = pkt[1] & 0x0f;
    const d1 = pkt[2];
    const d2 = pkt[3];
    // Only synthesize USB-out notes when no Move-internal notes are playing for the same event.
    // Bloom sends Move notes before USB notes, so track active USB notes only if needed.
    if (status === 0x90 && d2 > 0 && !synth.voices.has(`${ch}:${d1}`)) {
      synth.noteOn(ch, d1, d2);
    } else if (status === 0x80 || (status === 0x90 && d2 === 0)) {
      synth.noteOff(ch, d1);
    }
    return true;
  };

  globalThis.host_get_move_info = () => ({
    valid: 1,
    playing: move.playing ? 1 : 0,
    rootNote: move.key,
    scale: move.scale,
    tempo: move.tempo,
    tsUpper: 4,
    selectedTrack: move.selected,
    tracks: [0, 1, 2, 3].map(i => ({ selected: i === move.selected ? 1 : 0 }))
  });

  globalThis.host_module_get_param = key => {
    if (key !== 'clock') return null;
    const beat = move.playing ? (Date.now() - move.startedAt) / (60000 / move.tempo) : -1;
    return `${beat.toFixed(4)} ${move.tempo.toFixed(3)}`;
  };

  globalThis.shadow_set_overtake_suppress_master_volume = v => {
    lastVolumeOwned = v;
  };

  globalThis.host_read_file = p => fs.read(p);
  globalThis.host_write_file = (p, c) => fs.write(p, c);
  globalThis.host_ensure_dir = () => true;
  globalThis.host_exit_module = () => { onExit?.(); };

  globalThis.clear_screen = () => {
    ctx.fillStyle = '#03050a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  globalThis.set_font = name => {
    isBigFont = typeof name === 'string' && name.includes('tamzen-20');
    applyFont();
    return true;
  };

  globalThis.text_width = text => measureText(text);

  globalThis.fill_rect = (x, y, w, h, color) => {
    ctx.fillStyle = color ? '#e8f6ff' : '#03050a';
    ctx.fillRect(Math.round(x) * OLED_SCALE, Math.round(y) * OLED_SCALE, Math.round(w) * OLED_SCALE, Math.round(h) * OLED_SCALE);
  };

  globalThis.set_pixel = (x, y, color) => {
    ctx.fillStyle = color ? '#e8f6ff' : '#03050a';
    ctx.fillRect(Math.round(x) * OLED_SCALE, Math.round(y) * OLED_SCALE, OLED_SCALE, OLED_SCALE);
  };

  globalThis.print = (x, y, text, color) => {
    if (!text) return;
    ctx.fillStyle = color ? '#e8f6ff' : '#03050a';
    applyFont();
    const step = isBigFont ? 12 : 5;
    const drawY = (isBigFont ? y - 2 : y - 1) * OLED_SCALE;
    for (let i = 0; i < text.length; i++) {
      ctx.fillText(text[i], Math.round(x + i * step) * OLED_SCALE, drawY);
    }
  };

  applyFont();
  globalThis.clear_screen();

  return {
    synth,
    move,
    getVolumeOwned: () => lastVolumeOwned,
    setTempo(bpm) {
      const clamped = Math.max(60, Math.min(180, Math.round(bpm)));
      if (move.playing) {
        const currentBeat = (Date.now() - move.startedAt) / (60000 / move.tempo);
        move.startedAt = Date.now() - currentBeat * (60000 / clamped);
      }
      move.tempo = clamped;
      emitState();
    },
    setKey(root, scale) {
      move.key = root;
      move.scale = scale;
      emitState();
    },
    resetSavedData() {
      try {
        const toRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(STORAGE_PREFIX)) toRemove.push(k);
        }
        toRemove.forEach(k => localStorage.removeItem(k));
      } catch {
        // Ignore.
      }
    }
  };
}
