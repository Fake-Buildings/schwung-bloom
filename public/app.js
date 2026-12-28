import { createBloomHost, MOVE_PALETTE } from '/host-shim.js';

const PAD0 = 68;
const STEP0 = 16;

const CC = {
  SHIFT: 49,
  MENU: 50,
  BACK: 51,
  CAPTURE: 52,
  MINUS: 54,
  PLUS: 55,
  UNDO: 56,
  LOOP: 58,
  COPY: 60,
  LEFT: 62,
  RIGHT: 63,
  PLAY: 85,
  REC: 86,
  MUTE: 88,
  SAMPLE: 118,
  DELETE: 119,
  JOG: 14,
  JOG_CLICK: 3,
  KNOB1: 71,
  VOLUME: 79,
  TRACK1: 43
};

const KNOB_LABELS = ['Mode', 'Speed', 'Dir', 'Octaves', 'Voicing', 'Curve', 'Ramp', 'Feel'];
const COLOUR_LABELS = ['ADD9', 'ADD11', 'ADD13', '#11', 'b9', '#9', 'b13', '+1'];
const MOD_LABELS = ['SUS2', 'SUS4', '6', 'MAJ7', '7', 'DIM', 'AUG', '-1'];
const MAJOR_KEYS = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K'];
const MINOR_KEYS = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I'];
const ROOT_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'];

const padEls = new Map();
const stepEls = new Map();
const buttonEls = new Map();
const trackEls = new Map();
const knobLedEls = new Map();

function isLightColor(hex) {
  if (!hex) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 135;
}

function paintPad(note, colorIdx) {
  const el = padEls.get(note) || stepEls.get(note);
  if (!el) return;
  const hex = MOVE_PALETTE[colorIdx] || null;
  if (!hex) {
    el.classList.remove('lit', 'dark-text-off');
    el.style.background = '';
    el.style.boxShadow = '';
    return;
  }
  el.classList.add('lit');
  el.classList.toggle('dark-text-off', !isLightColor(hex));
  el.style.background = hex;
  el.style.boxShadow = `0 0 18px ${hex}88, inset 0 1px 0 rgba(255,255,255,0.28)`;
}

function paintButton(cc, colorIdx) {
  const hex = MOVE_PALETTE[colorIdx] || null;
  if (cc >= 40 && cc <= 43) {
    const trackIdx = 43 - cc;
    const tr = trackEls.get(trackIdx);
    if (!tr) return;
    const dot = tr.querySelector('.led-dot');
    if (dot) {
      dot.style.background = hex || '#171a20';
      dot.style.boxShadow = hex ? `0 0 10px ${hex}` : '';
    }
    return;
  }
  if (cc >= CC.KNOB1 && cc < CC.KNOB1 + 8) {
    const led = knobLedEls.get(cc);
    if (!led) return;
    led.style.background = hex || '#171a20';
    led.style.borderColor = hex || '#353b47';
    led.style.boxShadow = hex ? `0 0 10px ${hex}, 0 0 3px ${hex}` : '';
    return;
  }
  const el = buttonEls.get(cc);
  if (!el) return;
  if (!hex) {
    el.classList.remove('lit');
    el.style.background = '';
    el.style.boxShadow = '';
    el.style.color = '';
    return;
  }
  el.classList.add('lit');
  el.style.background = hex;
  el.style.boxShadow = `0 0 14px ${hex}99`;
  el.style.color = isLightColor(hex) ? '#09101c' : '#f5f9ff';
}

const oledCanvas = document.getElementById('oled');
const audioStatus = document.getElementById('audio-status');

const host = createBloomHost({
  canvas: oledCanvas,
  onPadLED: paintPad,
  onButtonLED: paintButton,
  onStateChange(moveState) {
    for (let t = 0; t < 4; t++) {
      trackEls.get(t)?.classList.toggle('selected', moveState.selected === t);
    }
    const tempoInput = document.getElementById('tempo-input');
    if (tempoInput && document.activeElement !== tempoInput) {
      tempoInput.value = moveState.tempo;
    }
  },
  onAudioStateChange(state) {
    if (!audioStatus) return;
    audioStatus.textContent = state === 'running' ? 'Audio ready' : 'Click any pad or button to start audio';
  },
  onExit() {
    if (audioStatus) audioStatus.textContent = 'Shift+Back pressed — would close POLLEN on Move';
  }
});

// Helper to send MIDI messages into the real src/ui.js
function midi(s, d1, d2) {
  host.synth.ensureContext();
  globalThis.onMidiMessageInternal?.([s, d1, d2]);
}

function sendNote(note, on, vel = 100) {
  midi(on ? 0x90 : 0x80, note, on ? vel : 0);
}

function sendButton(cc, on) {
  midi(0xb0, cc, on ? 127 : 0);
}

function sendEncoder(cc, delta) {
  if (!delta) return;
  const val = delta > 0 ? Math.min(63, delta) : 128 + Math.max(-64, delta);
  midi(0xb0, cc, val);
}

// Build 8 rotary knobs
const knobsRow = document.getElementById('knobs-row');
const knobAngles = new Array(8).fill(0);

function attachRotary(container, capEl, onDelta, onClick) {
  let dragging = false;
  let startY = 0;
  let acc = 0;
  let moved = false;

  container.addEventListener('pointerdown', e => {
    e.preventDefault();
    host.synth.ensureContext();
    dragging = true;
    moved = false;
    startY = e.clientY;
    acc = 0;
    container.classList.add('dragging');
    container.setPointerCapture(e.pointerId);
  });

  container.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dy = startY - e.clientY;
    if (Math.abs(dy) > 3) moved = true;
    const steps = Math.trunc((dy - acc) / 10);
    if (steps !== 0) {
      acc += steps * 10;
      onDelta(steps);
    }
  });

  const end = () => {
    if (!dragging) return;
    dragging = false;
    container.classList.remove('dragging');
    if (!moved && onClick) onClick();
  };
  container.addEventListener('pointerup', end);
  container.addEventListener('pointercancel', end);

  container.addEventListener('wheel', e => {
    e.preventDefault();
    host.synth.ensureContext();
    onDelta(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
}

for (let i = 0; i < 8; i++) {
  const wrap = document.createElement('div');
  wrap.className = 'knob-wrap';
  wrap.title = `Knob ${i + 1}: ${KNOB_LABELS[i]} (drag vertically or scroll)`;
  const cap = document.createElement('div');
  cap.className = 'knob-cap';
  const led = document.createElement('span');
  led.className = 'knob-led';
  const lbl = document.createElement('span');
  lbl.className = 'knob-label';
  lbl.textContent = KNOB_LABELS[i];
  wrap.append(cap, led, lbl);
  knobsRow.appendChild(wrap);
  knobLedEls.set(CC.KNOB1 + i, led);

  attachRotary(wrap, cap, delta => {
    knobAngles[i] = Math.max(-135, Math.min(135, knobAngles[i] + delta * 14));
    cap.style.transform = `rotate(${knobAngles[i]}deg)`;
    sendEncoder(CC.KNOB1 + i, delta);
  });
}

// Jog wheel + Volume knob
let jogAngle = 0;
const jogCap = document.getElementById('jog-wheel');
const turnJog = delta => {
  jogAngle += delta * 18;
  jogCap.style.transform = `rotate(${jogAngle}deg)`;
  sendEncoder(CC.JOG, delta);
};
attachRotary(jogCap, jogCap, turnJog, () => {
  sendButton(CC.JOG_CLICK, true);
  setTimeout(() => sendButton(CC.JOG_CLICK, false), 60);
});
document.getElementById('jog-left').addEventListener('click', () => turnJog(-1));
document.getElementById('jog-right').addEventListener('click', () => turnJog(1));
document.getElementById('jog-click').addEventListener('click', () => {
  sendButton(CC.JOG_CLICK, true);
  setTimeout(() => sendButton(CC.JOG_CLICK, false), 60);
});

let volAngle = 0;
const volWrap = document.getElementById('vol-knob');
const volCap = volWrap.querySelector('.knob-cap');
attachRotary(volWrap, volCap, delta => {
  volAngle = Math.max(-135, Math.min(135, volAngle + delta * 14));
  volCap.style.transform = `rotate(${volAngle}deg)`;
  sendEncoder(CC.VOLUME, delta);
});

// Build left hardware button bank
const leftBank = document.getElementById('left-bank');
const leftButtons = [
  { label: 'Copy', cc: CC.COPY, wide: true },
  { label: 'Shift', cc: CC.SHIFT, wide: true, toggleShift: true },
  { label: 'Menu', cc: CC.MENU },
  { label: 'Back', cc: CC.BACK },
  { label: 'Capture', cc: CC.CAPTURE },
  { label: 'Sample', cc: CC.SAMPLE },
  { label: 'Loop', cc: CC.LOOP },
  { label: 'Undo', cc: CC.UNDO },
  { label: 'Mute', cc: CC.MUTE },
  { label: 'Del', cc: CC.DELETE },
  { label: '-', cc: CC.MINUS },
  { label: '+', cc: CC.PLUS },
  { label: '◀', cc: CC.LEFT },
  { label: '▶', cc: CC.RIGHT }
];

let shiftHeldByKey = false;
function createMomentaryButton(cfg, parent) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'hw-btn' + (cfg.wide ? ' wide' : '');
  btn.textContent = cfg.label;
  parent.appendChild(btn);
  buttonEls.set(cfg.cc, btn);

  let down = false;
  const press = e => {
    e.preventDefault();
    if (down) return;
    down = true;
    btn.classList.add('pressed');
    btn.setPointerCapture?.(e.pointerId);
    sendButton(cfg.cc, true);
  };
  const release = () => {
    if (!down) return;
    down = false;
    btn.classList.remove('pressed');
    sendButton(cfg.cc, false);
  };
  btn.addEventListener('pointerdown', press);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  return btn;
}

leftButtons.forEach(b => createMomentaryButton(b, leftBank));

// Track buttons 1-4
const trackCol = document.getElementById('track-col');
for (let t = 0; t < 4; t++) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'track-btn' + (t === 2 ? ' selected' : '');
  btn.innerHTML = `<span class="led-dot"></span><span>T${t + 1}</span>`;
  trackCol.appendChild(btn);
  trackEls.set(t, btn);

  const cc = CC.TRACK1 - t;
  btn.addEventListener('pointerdown', e => {
    e.preventDefault();
    btn.setPointerCapture?.(e.pointerId);
    sendButton(cc, true);
  });
  btn.addEventListener('pointerup', () => sendButton(cc, false));
  btn.addEventListener('pointercancel', () => sendButton(cc, false));
}

// Transport buttons (Play / Record)
const transportStrip = document.getElementById('transport-strip');
createMomentaryButton({ label: 'Play', cc: CC.PLAY }, transportStrip);
createMomentaryButton({ label: 'Rec', cc: CC.REC }, transportStrip);

// 4x8 pad grid: top row (row 3) down to bottom row (row 0)
const padGrid = document.getElementById('pad-grid');
let activePointerPad = new Map();

function triggerPadFromPointer(pointerId, note) {
  const prev = activePointerPad.get(pointerId);
  if (prev === note) return;
  if (prev !== undefined) {
    padEls.get(prev)?.classList.remove('pressed');
    sendNote(prev, false);
  }
  activePointerPad.set(pointerId, note);
  if (note !== null) {
    padEls.get(note)?.classList.add('pressed');
    sendNote(note, true, 102);
  }
}

for (let displayRow = 3; displayRow >= 0; displayRow--) {
  for (let col = 0; col < 8; col++) {
    const note = PAD0 + displayRow * 8 + col;
    const pad = document.createElement('div');
    pad.className = 'pad';
    pad.dataset.note = String(note);

    let mainLabel = '';
    let keyHint = '';
    if (displayRow === 3) {
      mainLabel = COLOUR_LABELS[col];
    } else if (displayRow === 2) {
      mainLabel = MOD_LABELS[col];
    } else if (displayRow === 1) {
      mainLabel = col === 7 ? 'SUB' : `${ROOT_NAMES[col]}m`;
      keyHint = MINOR_KEYS[col];
    } else {
      mainLabel = col === 7 ? 'SLASH' : ROOT_NAMES[col];
      keyHint = MAJOR_KEYS[col];
    }

    pad.innerHTML = `<span class="pad-main">${mainLabel}</span><span class="pad-key">${keyHint}</span>`;
    padGrid.appendChild(pad);
    padEls.set(note, pad);
  }
}

// Pointer drag strumming across the pad grid!
padGrid.addEventListener('pointerdown', e => {
  const pad = e.target.closest('.pad');
  if (!pad) return;
  e.preventDefault();
  padGrid.setPointerCapture?.(e.pointerId);
  triggerPadFromPointer(e.pointerId, Number(pad.dataset.note));
});

padGrid.addEventListener('pointermove', e => {
  if (!activePointerPad.has(e.pointerId)) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const pad = el?.closest?.('.pad');
  if (pad) triggerPadFromPointer(e.pointerId, Number(pad.dataset.note));
});

const releaseGridPointer = e => {
  if (!activePointerPad.has(e.pointerId)) return;
  triggerPadFromPointer(e.pointerId, null);
  activePointerPad.delete(e.pointerId);
};
padGrid.addEventListener('pointerup', releaseGridPointer);
padGrid.addEventListener('pointercancel', releaseGridPointer);

// 16 step buttons
const stepsGrid = document.getElementById('steps-grid');
for (let s = 0; s < 16; s++) {
  const note = STEP0 + s;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'step-btn';
  btn.textContent = String(s + 1);
  stepsGrid.appendChild(btn);
  stepEls.set(note, btn);

  let down = false;
  btn.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (down) return;
    down = true;
    btn.classList.add('pressed');
    btn.setPointerCapture?.(e.pointerId);
    sendNote(note, true, 100);
  });
  const up = () => {
    if (!down) return;
    down = false;
    btn.classList.remove('pressed');
    sendNote(note, false);
  };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
}

// Top toolbar controls
const tempoInput = document.getElementById('tempo-input');
tempoInput.addEventListener('change', () => {
  host.setTempo(Number(tempoInput.value) || 120);
});

const gainInput = document.getElementById('gain-input');
gainInput.addEventListener('input', () => {
  host.synth.setVolume(Number(gainInput.value));
});

const muteBtn = document.getElementById('mute-btn');
muteBtn.addEventListener('click', () => {
  const nextMuted = !host.synth.muted;
  host.synth.setMuted(nextMuted);
  muteBtn.textContent = nextMuted ? 'Audio Muted' : 'Audio On';
  muteBtn.classList.toggle('active', nextMuted);
});

document.getElementById('reset-btn').addEventListener('click', () => {
  host.synth.allNotesOff();
  host.resetSavedData();
  globalThis.init?.();
});

// Help guide modal populated from the real /src/help.json
const helpBackdrop = document.getElementById('help-backdrop');
const helpGrid = document.getElementById('help-grid');
let helpLoaded = false;

async function openHelp() {
  helpBackdrop.hidden = false;
  if (helpLoaded) return;
  try {
    const res = await fetch('/src/help.json');
    const data = await res.json();
    helpGrid.innerHTML = '';
    for (const section of data.children || []) {
      const card = document.createElement('div');
      card.className = 'help-card';
      const h3 = document.createElement('h3');
      h3.textContent = section.title;
      const pre = document.createElement('pre');
      pre.textContent = (section.lines || []).join('\n');
      card.append(h3, pre);
      helpGrid.appendChild(card);
    }
    helpLoaded = true;
  } catch {
    helpGrid.textContent = 'Could not load help guide.';
  }
}

document.getElementById('help-btn').addEventListener('click', openHelp);
document.getElementById('help-close').addEventListener('click', () => {
  helpBackdrop.hidden = true;
});
helpBackdrop.addEventListener('click', e => {
  if (e.target === helpBackdrop) helpBackdrop.hidden = true;
});

// Computer keyboard bindings
const heldKeys = new Set();
const keyToPad = {};
MAJOR_KEYS.forEach((k, i) => { keyToPad[k.toLowerCase()] = PAD0 + i; });
MINOR_KEYS.forEach((k, i) => { keyToPad[k.toLowerCase()] = PAD0 + 8 + i; });
['1', '2', '3', '4', '5', '6', '7', '8'].forEach((k, i) => { keyToPad[k] = PAD0 + 24 + i; });

window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.repeat) return;
  const k = e.key.toLowerCase();

  if (k === 'shift' && !shiftHeldByKey) {
    shiftHeldByKey = true;
    sendButton(CC.SHIFT, true);
    return;
  }

  if (k === ' ') {
    e.preventDefault();
    sendButton(CC.PLAY, true);
    return;
  }
  if (k === 'c') { sendButton(CC.CAPTURE, true); return; }
  if (k === 'arrowleft') { e.preventDefault(); sendButton(CC.LEFT, true); return; }
  if (k === 'arrowright') { e.preventDefault(); sendButton(CC.RIGHT, true); return; }
  if (k === '-') { sendButton(CC.MINUS, true); return; }
  if (k === '=' || k === '+') { sendButton(CC.PLUS, true); return; }
  if (k === 'escape') { helpBackdrop.hidden = true; sendButton(CC.BACK, true); return; }

  const note = keyToPad[k];
  if (note !== undefined && !heldKeys.has(k)) {
    heldKeys.add(k);
    padEls.get(note)?.classList.add('pressed');
    sendNote(note, true, 102);
  }
});

window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  if (k === 'shift' && shiftHeldByKey) {
    shiftHeldByKey = false;
    sendButton(CC.SHIFT, false);
    return;
  }
  if (k === ' ') { sendButton(CC.PLAY, false); return; }
  if (k === 'c') { sendButton(CC.CAPTURE, false); return; }
  if (k === 'arrowleft') { sendButton(CC.LEFT, false); return; }
  if (k === 'arrowright') { sendButton(CC.RIGHT, false); return; }
  if (k === '-') { sendButton(CC.MINUS, false); return; }
  if (k === '=' || k === '+') { sendButton(CC.PLUS, false); return; }
  if (k === 'escape') { sendButton(CC.BACK, false); return; }

  const note = keyToPad[k];
  if (note !== undefined && heldKeys.has(k)) {
    heldKeys.delete(k);
    padEls.get(note)?.classList.remove('pressed');
    sendNote(note, false);
  }
});

// Boot the REAL Bloom module (src/ui.js + src/chords.mjs)!
await import('/src/ui.js');
globalThis.init();

// Wire the Strum Engine panel directly to Bloom's real config.
const strumApi = globalThis.__bloomStrum;
if (strumApi) {
  const fillSelect = (id, items) => {
    const el = document.getElementById(id);
    if (!el) return null;
    el.innerHTML = '';
    items.forEach((item, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = typeof item === 'string' ? item : item.name;
      el.appendChild(opt);
    });
    return el;
  };

  const els = {
    mode: fillSelect('s-mode', strumApi.options.modes),
    rate: fillSelect('s-rate', strumApi.options.rates),
    dir: fillSelect('s-dir', strumApi.options.dirs),
    move: fillSelect('s-move', strumApi.options.moves),
    spread: fillSelect('s-spread', strumApi.options.spreads),
    curve: fillSelect('s-curve', strumApi.options.curves),
    ramp: fillSelect('s-ramp', strumApi.options.ramps),
    ms: document.getElementById('s-ms'),
    msVal: document.getElementById('s-ms-val'),
    feel: document.getElementById('s-feel'),
    feelVal: document.getElementById('s-feel-val'),
    seed: document.getElementById('s-seed'),
    seedVal: document.getElementById('s-seed-val')
  };

  const syncStrumUI = () => {
    const s = strumApi.get();
    if (els.mode && document.activeElement !== els.mode) els.mode.value = String(s.mode);
    if (els.rate && document.activeElement !== els.rate) els.rate.value = String(s.rate);
    if (els.dir && document.activeElement !== els.dir) els.dir.value = String(s.strumDir);
    if (els.move && document.activeElement !== els.move) els.move.value = String(s.strumMove);
    if (els.spread && document.activeElement !== els.spread) els.spread.value = String(s.spread);
    if (els.curve && document.activeElement !== els.curve) els.curve.value = String(s.strumCurve);
    if (els.ramp && document.activeElement !== els.ramp) els.ramp.value = String(s.strumRamp);
    if (els.ms && document.activeElement !== els.ms) els.ms.value = String(s.strumMs);
    if (els.msVal) els.msVal.textContent = `${s.strumMs}ms`;
    if (els.feel && document.activeElement !== els.feel) els.feel.value = String(s.feel);
    if (els.feelVal) els.feelVal.textContent = String(s.feel);
    if (els.seed && document.activeElement !== els.seed) els.seed.value = String(s.strumSeed);
    if (els.seedVal) els.seedVal.textContent = `#${s.strumSeed}`;
  };

  const bind = (el, key, ev = 'change') => {
    if (!el) return;
    el.addEventListener(ev, () => {
      host.synth.ensureContext();
      strumApi.set({ [key]: Number(el.value) });
      syncStrumUI();
    });
  };

  bind(els.mode, 'mode');
  bind(els.rate, 'rate');
  bind(els.dir, 'strumDir');
  bind(els.move, 'strumMove');
  bind(els.spread, 'spread');
  bind(els.curve, 'strumCurve');
  bind(els.ramp, 'strumRamp');
  bind(els.ms, 'strumMs', 'input');
  bind(els.feel, 'feel', 'input');
  bind(els.seed, 'strumSeed', 'input');

  syncStrumUI();
  setInterval(syncStrumUI, 250);
}

// Drive Bloom's tick loop (~60 Hz)
setInterval(() => {
  globalThis.tick?.();
}, 16);
