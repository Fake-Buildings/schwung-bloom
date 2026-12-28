/*
 * POLLEN: an Orchid-style chord instrument and 8-lane Euclidean sequencer for Ableton Move
 * (Schwung overtake module). Forked from Bloom by Ben Dalton (bondobd/schwung-bloom).
 *
 * Chords go to Move Track 3 and the optional bass to Track 2 by default (Track 1 is
 * drums in a new Set), injected on cable 2 so Move's own instruments play them.
 * Routing follows each track's MIDI In setting (Shift+Track button on Move): a track on
 * a fixed channel gets that channel; a track on Auto only hears MIDI while selected, so
 * POLLEN selects the chord track by pressing its Track button for you.
 *
 * The controls are documented once, in README.md (and on the device in help.json).
 */

import { setLED, setButtonLED, decodeDelta, isNoiseMessage, invalidateLedCache } from '/data/UserData/schwung/shared/input_filter.mjs';
import { announce } from '/data/UserData/schwung/shared/screen_reader.mjs';
import {
    NAMES, QUAL, EXT, MAJOR, scaleFor, padChord, renderChord, varyChord,
    smoothVoicing, voicingLabel,
    STRUM_DIRS, STRUM_MOVES, STRUM_CURVES, STRUM_RAMPS,
    HARMONIES, VOICINGS, OCTAVES, applyVoicing, stackOctaves,
    orderStrumNotes, curveOffset, rampFactor,
    SUB_MODES, SLASH_MODES, applySub, slashBassPc,
    EUCL_TIMINGS, EUCL_NOTE_MODES, DEFAULT_EUCL_LANES, euclidPattern
} from './chords.mjs';

const SUB_PAD = 15, SLASH_PAD = 7;

const PAD0 = 68, STEP0 = 16;
const CC_JOG = 14, CC_JOG_CLICK = 3, CC_KNOB1 = 71, CC_KNOB8 = 78;
const CC_MENU = 50, CC_BACK = 51;
const MENU_HOLD_MS = 250;
const CC_SHIFT = 49, CC_DELETE = 119, CC_UNDO = 56, CC_LOOP = 58, CC_CAPTURE = 52, CC_COPY = 60, CC_SAMPLE = 118;
const CC_DOWN = 54, CC_UP = 55, CC_LEFT = 62, CC_RIGHT = 63, CC_PLAY = 85, CC_REC = 86, CC_VOLUME = 79, CC_MUTE = 88;
const OUT_PER_TICK = 6;
const LONG_PRESS_MS = 450;
const BIG_FONT = '/data/UserData/schwung/host/fonts/tamzen-20.png';
const DEFAULT_FONT = '/data/UserData/schwung/host/font.png';
const STATE_DIR = '/data/UserData/schwung/config/pollen';
const ACTIVE_SET = '/data/UserData/schwung/active_set.txt';
const SETS_DIR = '/data/UserData/UserLibrary/Sets';
const CC_TRACK1 = 43;          // Track buttons are CC 43 (Track 1) down to CC 40 (Track 4)
const LEDS_PER_TICK = 8;
const TOAST_MS = 1400;
const SETTINGS_VERSION = 3;

const COL = {
    off: 0, white: 120, grey: 118, dgrey2: 124,
    violet: 19, dviolet: 101, vdviolet: 102,
    maj: 3, majOut: 68, min: 15, minOut: 94, held: 126, clash: 65, dclash: 66,
    mem: 95, memOn: 16, memSlot: 124, loop: 3, rec: 127
};

const LAYER_COL = {
    none: 120,    // white
    shift: 127,   // red
    copy: 5,      // orange
    mute: 4,      // yellow
    sample: 3,    // green
    capture: 15,  // blue
    loop: 17,     // indigo
    del: 19,      // violet
    undo: 18      // pink
};

/*
 * Pad colour themes (ROUTING knob 4, or Shift+knob 8). maj/min: in-key chord pads; majOut/minOut: out-of-key ones when
 * playable; held: the sounding chord; strum: strum-plate tones; type/typeDim/typeIdle: top row
 * in key (held, available, nothing to modify); clash/dclash: top row taking the chord out of key.
 */
const THEMES = [
    { name: 'OCEAN', maj: 14, min: 17, majOut: 92, minOut: 98, held: 120, grey: 119,
      violet: 16, dviolet: 95, vdviolet: 96, clash: 24, dclash: 112 },
    { name: 'MOONLIGHT', maj: 120, min: 118, majOut: 123, minOut: 124, held: 16, grey: 119,
      violet: 118, dviolet: 119, vdviolet: 124, clash: 5, dclash: 74 },
    { name: 'SUNSET', maj: 5, min: 24, majOut: 74, minOut: 112, held: 120, grey: 119,
      violet: 4, dviolet: 71, vdviolet: 72, clash: 18, dclash: 100 },
    { name: 'CLASSIC', maj: 3, min: 15, majOut: 68, minOut: 94, held: 126, grey: 118,
      violet: 19, dviolet: 101, vdviolet: 102, clash: 65, dclash: 66 }
];

function applyTheme() {
    cfg.theme = clamp(cfg.theme, 0, THEMES.length - 1);
    const { name, ...colors } = THEMES[cfg.theme];
    Object.assign(COL, colors);
    ledShown.fill(-1);
}
const MODES = ['CHORD', 'STRUM', 'SLOP', 'ARP', 'PULSE', 'SYNC STRUM', 'EUCL RHYTHM', 'EUCL METER'];
const M_CHORD = 0, M_STRUM = 1, M_SLOP = 2, M_ARP = 3, M_PULSE = 4, M_SYNC_STRUM = 5, M_EUCL_RHYTHM = 6, M_EUCL_METER = 7;
const RATES = [
    ['2 BAR', '2bar'], ['1 BAR', 'bar'], ['1/2', 2],
    ['1/4', 1], ['1/4T', 2 / 3], ['1/8', 0.5], ['1/8T', 1 / 3],
    ['1/16', 0.25], ['1/16T', 1 / 6], ['1/32', 0.125], ['1/32T', 1 / 12]
];
const SOUNDS = ['ON', 'MUTED', 'HOLD'];
const S_ON = 0, S_MUTED = 1, S_HOLD = 2;
const OUTS = ['MOVE', 'MOVE + USB', 'USB'];
const OUT_MOVE = 0, OUT_USB = 2;
const STEP_BEATS = [1, 2, 3, 4, 6, 8, 12, 16, 20, 24, 28, 32];
const KNOB_NAMES = ['PLAY MODE', 'SPEED', 'DIRECTION', 'OCTAVES', 'VOICING', 'CURVE', 'RAMP', 'FEEL'];
const SWINGS = [50, 55, 60, 65, 70, 75];
const SHORT_MODES = ['CHORD', 'STRUM', 'SLOP', 'ARP', 'PULSE', 'SYNC', 'E-RHYT', 'E-METR'];
const GATES = [0.25, 0.5, 0.75, 1];
const VEL_STRUMS = ['OFF', 'HARD=FAST', 'SOFT=FAST'];
// Row 4 (top, row === 3, ids 0..7): add9, add11, add13, #11, b9, #9, b13, +1 semitone
const ROW3_MODS = [
    ['e', '9', 'ADD9', '9'], ['e', '11', 'ADD11', '11'], ['e', '13', 'ADD13', '13'], ['e', '#11', '#11', '11'],
    ['e', 'b9', 'b9', '9'], ['e', '#9', '#9', '9'], ['e', 'b13', 'b13', '13'], ['tr', 1, '+1', 'tr']
];
// Row 3 (2nd from top, row === 2, ids 8..15): sus2, sus4, 6, maj7, 7, dim, aug, -1 semitone
const ROW2_MODS = [
    ['q', 'sus2', 'SUS2', 'q'], ['q', 'sus', 'SUS4', 'q'], ['e', '6', '6', '7'], ['e', 'M7', 'MAJ7', '7'],
    ['e', 'm7', '7', '7'], ['q', 'dim', 'DIM', 'q'], ['q', 'aug', 'AUG', 'q'], ['tr', -1, '-1', 'tr']
];
const ALL_MODS = ROW3_MODS.concat(ROW2_MODS);
const PLAYER_PAD = 64;
const STRIKES = [
    { label: 'PLAIN', ext: [] }, { label: 'SUS2', q: 'sus2', ext: [] }, { label: 'SUS4', q: 'sus', ext: [] }, { label: '6', ext: ['6'] },
    { label: '7', ext: ['m7'] }, { label: 'MAJ7', ext: ['M7'] }, { label: 'ADD9', ext: ['9'] }, { label: '9', ext: ['m7', '9'] }
];

const MODE_PRESET_KEYS = [
    'strumMs', 'rate', 'strumDir', 'octaves', 'spread', 'strumCurve', 'strumRamp', 'feel',
    'harmony', 'swing', 'strumSeed', 'beats', 'gate', 'strumMove', 'prob',
    'loopChord', 'subMode', 'slashMode'
];

/* Saved between sessions. */
const cfg = {
    v: SETTINGS_VERSION, mode: M_STRUM, strumMs: 35, rate: 5, bass: false, chordCh: 2, bassCh: 1,
    smooth: true, spread: 0, octaves: 0, harmony: 0, feel: 0, sound: S_ON, keyLock: true, vol: 100, beats: 0, strike: false, theme: 0, out: OUT_MOVE,
    gate: 1, strumDir: 0, swing: 0,
    strumMove: 0, strumCurve: 0, strumRamp: 0, strumSeed: 1,
    velStrum: 0, loopChord: false, arpUnified: true, voicingSplit: true, strum2Removed: true,
    subMode: 0, slashMode: 0,
    prob: 100,
    eucl: DEFAULT_EUCL_LANES.map(l => ({ ...l })),
    modePresets: {}
};

const st = {
    oct: 0, voicing: 0,
    keyRoot: 0, scale: MAJOR, scaleName: 'MAJOR', turn: 0,
    tempo: 120, beatsPerBar: 4, tracks: [],
    heldTypes: [],              // type-pad columns in press order
    stuckTypes: [],             // type pads tapped while a chord was held: they stay on that chord
    typesDown: [],              // type pads under a finger, in press order
    rootPad: -1, rootDown: false, latched: false, rootVel: 100,
    notes: [], bassNote: -1, name: '--', prev: null, cur: null,
    last: null,                 // last chord played, for Shift+step
    sounding: new Map(),        // pad key -> [{ch, note, on}]
    queue: [],                  // pending note-ons {at, pad, ch, note, vel, entry}
    arp: null,                  // {pad, base, notes, ch, vel, i, dir, next, on, offAt}
    player: null,               // a run (see newRun) plus waiting/linked/startBy for Play
    clock: undefined,           // {beat, at} from the DSP; null when it doesn't answer
    playingSince: 0, recAt: 0,  // when Move started; when Bloom last pressed Move's Record
    range: null,                // kept in file schema for compatibility (unused)
    sel: null,                  // pick-then-strike: {pad, pc, q} of the picked chord
    armNotes: [],               // what the strum row plays once the pads are let go: the last chord, or the picked one
    bounce: null,               // recording onto Move tracks, see tickBounce
    liveTake: null,             // a live take being recorded, see tickLive
    heldStep: -1, movePlaying: false, homeTrack: -1,
    shift: false, copy: false, mute: false, sample: false, capture: false, loop: false,
    del: false, undoHeld: false,
    euclLane: 0,                // selected Euclidean lane (0..7) edited on Sample layer
    subDown: false, subOn: false, subStick: false, subPick: 0,
    slashDown: false, slashOn: false, slashStick: false, slashStep: 0, slashPick: 0,
    chordLoop: null,
    mems: new Array(16).fill(null), undo: [], memsAt: 0, setId: '',
    stepTakes: [],              // earlier versions per step, for turning the wheel back
    toast: null,                // {title, value, until}
    knobAcc: new Array(40).fill(0),   // detents towards the next value, per page knob
    menu: null,                 // {at, shown, used}: Menu held; the knob map shows after a moment
    settings: null,             // {i, edit}: the Settings list a tap on Menu opens
    strumDown: false,           // the last strum's direction, for ALTERNATE
    lastRandDir: -1, lastRandCurve: -1, lastRandRamp: -1, lastRandSpread: -1,
    moveRoot: -1, moveScaleName: '', keyOwn: false, moveUnread: false,  // the Set's key, and whether Bloom overrides it
    inModes: [], selTrack: -1,  // per track: 'auto' | 'none' | channel 0-15, from the Set file
    controlQueue: [], controlAt: 0, echoes: [],
    out: [], live: new Set(), recheck: [],  // paced MIDI out, notes Move is sounding, note-offs to repeat
    usbOut: [], usbLive: new Set(),         // the same for the USB-A port
    plusMinus: null,            // {dir, at, fired}: a -/+ press on a held step, for long press
    navStep: -1,
    repaintAt: [],              // when to draw every light again, after Move drew its own
    trackHeld: -1, trackPressed: false,  // a track button held in Bloom, and whether Move has been sent its press
    select: { target: -1, tries: 0, at: 0 },
    dirty: true, ticks: 0, btnLeds: {}
};
const ledShown = new Array(48).fill(-1);
let bigFont = false;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ---------- storage ---------- */

function readJson(path) {
    try {
        const raw = typeof host_read_file === 'function' ? host_read_file(path) : null;
        return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
}

function writeJson(path, obj) {
    try {
        if (typeof host_write_file !== 'function') return;
        if (typeof host_ensure_dir === 'function') host_ensure_dir(STATE_DIR);
        host_write_file(path, JSON.stringify(obj));
    } catch (e) { console.log('pollen: save failed ' + e); }
}

function migrateOldMode(mode) {
    if (mode === 5) return 4;           // old ARP UP/DN -> old unified ARP (4)
    if (mode === 6) return 5;           // old PULSE -> 5
    if (mode === 7) return 6;           // old SYNC STRUM -> 6
    return mode;
}

function migrateRemovedStrum2(mode) {
    if (mode === 2) return M_STRUM;     // removed STRUM 2OCT -> STRUM
    if (mode >= 3) return mode - 1;
    return mode;
}

function cloneEucl(lanes) {
    return (Array.isArray(lanes) ? lanes : DEFAULT_EUCL_LANES).map(l => ({ ...l }));
}

function normalizeEucl(rawEucl) {
    const arr = Array.isArray(rawEucl) ? rawEucl : [];
    return DEFAULT_EUCL_LANES.map((def, i) => {
        const l = arr[i] && typeof arr[i] === 'object' ? arr[i] : def;
        const steps = clamp(Math.round(Number(l.steps) || def.steps), 1, 16);
        const events = clamp(l.events != null ? Math.round(Number(l.events)) : def.events, 0, steps);
        const rot = clamp(l.rot != null ? Math.round(Number(l.rot)) : def.rot, 0, steps - 1);
        const timing = clamp(l.timing != null ? Math.round(Number(l.timing)) : def.timing, 0, EUCL_TIMINGS.length - 1);
        const dir = clamp(l.dir != null ? Math.round(Number(l.dir)) : def.dir, 0, STRUM_DIRS.length - 1);
        const noteMode = clamp(l.noteMode != null ? Math.round(Number(l.noteMode)) : def.noteMode, 0, EUCL_NOTE_MODES.length - 1);
        const prob = clamp(l.prob != null && Number.isFinite(Number(l.prob)) ? Math.round(Number(l.prob)) : def.prob, 0, 100);
        const swing = clamp(l.swing != null ? Math.round(Number(l.swing)) : def.swing, 0, SWINGS.length - 1);
        return { steps, events, rot, timing, dir, noteMode, prob, swing };
    });
}

function clampModeParams() {
    cfg.spread = clamp(cfg.spread, 0, VOICINGS.length - 1);
    cfg.octaves = clamp(cfg.octaves, 0, OCTAVES.length - 1);
    cfg.harmony = clamp(cfg.harmony, 0, HARMONIES.length - 1);
    cfg.rate = clamp(cfg.rate, 0, RATES.length - 1);
    cfg.feel = clamp(cfg.feel, 0, 10);
    cfg.strumMs = clamp(cfg.strumMs, 5, 500);
    if (!GATES.includes(cfg.gate)) cfg.gate = 1;
    cfg.strumDir = clamp(cfg.strumDir, 0, STRUM_DIRS.length - 1);
    cfg.strumMove = clamp(cfg.strumMove, 0, STRUM_MOVES.length - 1);
    cfg.strumCurve = clamp(cfg.strumCurve, 0, STRUM_CURVES.length - 1);
    cfg.strumRamp = clamp(cfg.strumRamp, 0, STRUM_RAMPS.length - 1);
    cfg.strumSeed = clamp(cfg.strumSeed, 1, 99);
    cfg.swing = clamp(cfg.swing, 0, SWINGS.length - 1);
    cfg.loopChord = !!cfg.loopChord;
    cfg.subMode = clamp(cfg.subMode, 0, SUB_MODES.length - 1);
    cfg.slashMode = clamp(cfg.slashMode, 0, SLASH_MODES.length - 1);
    cfg.prob = clamp(Number.isFinite(cfg.prob) ? Math.round(cfg.prob) : 100, 0, 100);
    cfg.eucl = normalizeEucl(cfg.eucl);
    if (cfg.beats && !STEP_BEATS.includes(cfg.beats)) cfg.beats = 0;
}

function captureModePreset() {
    const p = {};
    for (const k of MODE_PRESET_KEYS) p[k] = cfg[k];
    p.eucl = cloneEucl(cfg.eucl);
    return p;
}

function applyModePreset(p) {
    if (!p || typeof p !== 'object') return;
    for (const k of MODE_PRESET_KEYS) {
        if (typeof p[k] === typeof cfg[k]) cfg[k] = p[k];
    }
    if (Array.isArray(p.eucl)) cfg.eucl = normalizeEucl(p.eucl);
    clampModeParams();
}

function setPlayMode(nextMode) {
    const target = clamp(nextMode, 0, MODES.length - 1);
    if (target === cfg.mode) return false;
    cfg.modePresets[cfg.mode] = captureModePreset();
    cfg.mode = target;
    if (cfg.modePresets[target]) applyModePreset(cfg.modePresets[target]);
    else cfg.modePresets[target] = captureModePreset();
    return true;
}

function snapshotPerf(existingBeats) {
    const snap = { mode: cfg.mode, bassOn: cfg.bass, eucl: cloneEucl(cfg.eucl) };
    for (const k of MODE_PRESET_KEYS) snap[k] = cfg[k];
    if (!snap.beats) {
        if (existingBeats) snap.beats = existingBeats;
        else delete snap.beats;
    }
    return snap;
}

function loadState() {
    const saved = readJson(STATE_DIR + '/settings.json');
    const needsArpMigration = !!(saved && saved.v === SETTINGS_VERSION && !saved.arpUnified);
    const needsVoicingMigration = !!(saved && saved.v === SETTINGS_VERSION && !saved.voicingSplit);
    const needsStrum2Migration = !!(saved && saved.v === SETTINGS_VERSION && !saved.strum2Removed);
    if (saved && saved.v === SETTINGS_VERSION)
        for (const k of Object.keys(cfg)) if (k !== 'modePresets' && typeof saved[k] === typeof cfg[k]) cfg[k] = saved[k];
    if (needsArpMigration) cfg.mode = migrateOldMode(cfg.mode);
    if (needsStrum2Migration) cfg.mode = migrateRemovedStrum2(cfg.mode);
    if (needsVoicingMigration) {
        const old = cfg.spread;
        if (old >= 3 && old <= 6) { cfg.spread = 0; cfg.octaves = old - 2; }
        else if (old >= 7 && old <= 9) { cfg.spread = 0; cfg.octaves = old - 1; }
        else if (old === 10) { cfg.spread = VOICINGS.length - 1; cfg.octaves = 0; }
    }
    cfg.arpUnified = true;
    cfg.voicingSplit = true;
    cfg.strum2Removed = true;
    cfg.mode = clamp(cfg.mode, 0, MODES.length - 1);
    cfg.sound = clamp(cfg.sound, 0, SOUNDS.length - 1);
    cfg.vol = clamp(cfg.vol, 0, 100);
    cfg.out = clamp(cfg.out, 0, OUTS.length - 1);
    cfg.chordCh = clamp(cfg.chordCh, 0, 3);
    cfg.bassCh = clamp(cfg.bassCh, -1, 3);
    cfg.theme = clamp(cfg.theme, 0, THEMES.length - 1);
    cfg.velStrum = clamp(cfg.velStrum, 0, VEL_STRUMS.length - 1);
    cfg.eucl = normalizeEucl(saved && saved.eucl);
    clampModeParams();
    cfg.modePresets = {};
    if (saved && saved.v === SETTINGS_VERSION && saved.modePresets && typeof saved.modePresets === 'object') {
        for (const [rawKey, rawPreset] of Object.entries(saved.modePresets)) {
            let idx = Number(rawKey);
            if (!Number.isInteger(idx) || !rawPreset || typeof rawPreset !== 'object') continue;
            if (needsArpMigration) idx = migrateOldMode(idx);
            if (needsStrum2Migration) {
                if (idx === 2) continue;
                if (idx >= 3) idx -= 1;
            }
            if (idx < 0 || idx >= MODES.length) continue;
            const copy = {};
            for (const k of MODE_PRESET_KEYS) if (typeof rawPreset[k] === typeof cfg[k]) copy[k] = rawPreset[k];
            copy.eucl = normalizeEucl(rawPreset.eucl);
            cfg.modePresets[idx] = copy;
        }
    }
    // Always keep active mode's preset synced with loaded top-level cfg values.
    cfg.modePresets[cfg.mode] = captureModePreset();
    loadMems();
    if (needsArpMigration) {
        st.mems.forEach(m => { if (m && m.mode != null) m.mode = migrateOldMode(m.mode); });
    }
    if (needsStrum2Migration) {
        st.mems.forEach(m => { if (m && m.mode != null) m.mode = migrateRemovedStrum2(m.mode); });
    }
}

function saveSettings() {
    cfg.modePresets[cfg.mode] = captureModePreset();
    writeJson(STATE_DIR + '/settings.json', cfg);
}

function currentSetId() {
    try {
        const raw = typeof host_read_file === 'function' ? host_read_file(ACTIVE_SET) : null;
        const id = raw ? raw.split('\n')[0].trim() : '';
        return /^[0-9a-f-]{8,}$/i.test(id) ? id : 'default';
    } catch (e) { return 'default'; }
}

function loadMems() {
    st.setId = currentSetId();
    const saved = readJson(STATE_DIR + '/set-' + st.setId + '.json');
    st.mems = new Array(16).fill(null);
    st.undo = []; st.stepTakes = [];
    st.range = null;
    if (saved && Array.isArray(saved.mems)) saved.mems.slice(0, 16).forEach((m, i) => { if (m && Array.isArray(m.notes)) st.mems[i] = repairMem(m); });
}

/*
 * `bass` is a step's bass note. Bloom 0.9 also stored the step's bass on/off setting there,
 * which made every saved step play bass and could replace the note with true/false.
 */
function repairMem(m) {
    if (typeof m.bass === 'number' && m.bassOn !== undefined) return m;
    const fixed = { ...m };
    if (typeof m.bass === 'boolean') fixed.bassOn = m.bass;
    if (typeof fixed.bass !== 'number') fixed.bass = renderChord(fixed).bass;
    return fixed;
}

function saveMems() { st.memsAt = 0; writeJson(STATE_DIR + '/set-' + st.setId + '.json', { mems: st.mems, range: null }); }

function editMems(fn) {
    st.undo.push({ mems: st.mems.slice(), range: null });
    if (st.undo.length > 30) st.undo.shift();
    fn();
    st.memsAt = Date.now();
    st.dirty = true;
}

function memOrder() { return st.mems.map((m, i) => (m ? i : -1)).filter(i => i >= 0); }

function playOrder() { return memOrder(); }

function inRange() { return true; }

/* ---------- routing to Move tracks ---------- */

function readInputModes() {
    try {
        const raw = typeof host_read_file === 'function' ? host_read_file(ACTIVE_SET) : null;
        const [id, name] = raw ? raw.split('\n').map(x => x.trim()) : [];
        const song = id && name ? host_read_file(SETS_DIR + '/' + id + '/' + name + '/Song.abl') : null;
        if (!song) { st.inModes = []; return; }
        const modes = [];
        const re = /"midiInputMode"\s*:\s*("auto"|\[[^\]]*\])/g;
        let m;
        while ((m = re.exec(song)) && modes.length < 4) {
            if (m[1] === '"auto"') modes.push('auto');
            else {
                const n = parseInt(m[1].replace(/[^0-9]/g, ''), 10);
                modes.push(isNaN(n) ? 'none' : clamp(n, 0, 15));
            }
        }
        st.inModes = modes;
    } catch (e) { st.inModes = []; }
}

/* How to reach a track: its fixed channel, or Auto (needs selecting) on a channel no other track claims. */
function route(track) {
    const mode = st.inModes[track];
    if (typeof mode === 'number') return { ch: mode, auto: false, off: false };
    if (mode === 'none') return { ch: track, auto: false, off: true };
    const claimed = st.inModes.filter(x => typeof x === 'number');
    let ch = track;
    if (claimed.includes(ch)) for (ch = 0; ch < 16 && claimed.includes(ch); ch++);
    return { ch, auto: true, off: false };
}

function chordRoute() { return route(cfg.chordCh); }

/* Only the selected track hears Auto, so bass for another Auto track plays on the chord track instead. */
/* cfg.bassCh is a track, or -1 for the chord track itself. */
function bassOnChords() { return cfg.bassCh < 0 || cfg.bassCh === cfg.chordCh; }

/* Where Record puts the bass: always its own track when it has one, Auto or not. */
function bassRecordRoute() { return bassOnChords() ? chordRoute() : route(cfg.bassCh); }

function bassRoute() {
    if (bassOnChords()) return { ...chordRoute(), onChords: true };
    const r = route(cfg.bassCh);
    if (r.auto && cfg.out !== OUT_USB) return { ...chordRoute(), onChords: true, needsSetup: true };
    return r;
}

function selectedTrack() {
    const i = st.tracks.findIndex(t => t && t.selected === 1);
    return i >= 0 ? i : st.selTrack;
}

/* Move redraws its own lights when it gets a button press, over Bloom's: draw them all again a few times after. */
function repaintSoon() { const now = Date.now(); st.repaintAt = [now + 150, now + 500, now + 1200]; }

function repaintIfDue() {
    if (!st.repaintAt.length || Date.now() < st.repaintAt[0]) return;
    st.repaintAt.shift();
    invalidateLedCache();
    ledShown.fill(-1);
    st.btnLeds = {};
}

/*
 * Reported on Move 2.1.1 with Schwung 1.8 (not yet confirmed): a button Bloom injects into Move
 * coming straight back to Bloom, which would take its own Play press for a second one. Each injected button is remembered
 * briefly and the first matching message back is dropped.
 */
const ECHO_MS = 150;

function injectToMove(pkt) {
    /* A button the user is holding (Delete or Mute in a combination) gets its release from them, not as an echo. */
    if ((pkt[1] & 0xf0) === 0xb0 && !pkt.held) st.echoes.push({ cc: pkt[2], val: pkt[3], at: Date.now() });
    move_midi_inject_to_move(pkt);
}

function isEcho(type, d1, d2) {
    if (type !== 0xb0 || !st.echoes.length) return false;
    const now = Date.now();
    st.echoes = st.echoes.filter(e => now - e.at < ECHO_MS);
    const i = st.echoes.findIndex(e => e.cc === d1 && e.val === d2);
    if (i < 0) return false;
    st.echoes.splice(i, 1);
    return true;
}

function heldCC(cc, val) { return Object.assign([0x0b, 0xb0, cc, val], { held: true }); }

function pressButton(cc) { st.controlQueue.push([0x0b, 0xb0, cc, 127], [0x0b, 0xb0, cc, 0]); }

/* Press the chord track's Track button on Move when it is on Auto and not selected. */
function requestSelect() { st.select = { target: cfg.chordCh, tries: 0, at: 0 }; }

function tickSelect() {
    const s = st.select;
    if (st.bounce || st.liveTake || st.trackHeld >= 0 || st.mute || s.target < 0 || !chordRoute().auto || st.moveUnread) return;
    const now = Date.now();
    if (selectedTrack() === s.target || s.tries >= 3 || now < s.at) return;
    pressButton(CC_TRACK1 - s.target);
    s.tries++;
    s.at = now + 1500;
}

/* Control presses go out one per 50 ms so Move sees press and release separately. */
function flushControls() {
    if (!st.controlQueue.length || Date.now() < st.controlAt) return;
    injectToMove(st.controlQueue.shift());
    repaintSoon();
    st.controlAt = Date.now() + 50;
}

/* ---------- MIDI out ---------- */

/*
 * Schwung's inject ring silently drops packets when full, and it holds them back after every
 * pad, button or knob event, so notes go out a few per tick and every note-off is repeated
 * once shortly after unless the note has started again. A lost note-off would hang the note.
 */
/* Record always goes to Move, since that is where the clips are made. */
function toMove() { return cfg.out !== OUT_USB || !!st.bounce || !!st.liveTake; }
function toUsb() { return cfg.out !== OUT_MOVE; }

/* External gear hears chords on channel 1 and bass on its own track on channel 2. */
function usbChannel(ch) { return ch === chordRoute().ch ? 0 : 1; }

function noteOn(ch, note, vel) {
    if (toMove()) { st.live.add(ch * 128 + note); st.out.push([0x29, 0x90 | ch, note, vel]); }
    if (toUsb()) { st.usbLive.add(ch * 128 + note); st.usbOut.push([0x09, 0x90 | usbChannel(ch), note, vel]); }
}

function noteOff(ch, note) {
    const key = ch * 128 + note;
    if (st.usbLive.delete(key)) st.usbOut.push([0x08, 0x80 | usbChannel(ch), note, 0]);
    if (!st.live.delete(key) && !toMove()) return;
    st.out.push([0x28, 0x80 | ch, note, 0]);
    st.recheck.push({ at: Date.now() + 150, ch, note });
}

/* The USB port says when it is full, so a refused packet waits for the next tick instead of being lost. */
function flushUsb() {
    if (typeof move_midi_external_send !== 'function') { st.usbOut = []; return; }
    for (let n = 0; n < OUT_PER_TICK && st.usbOut.length; n++) {
        if (move_midi_external_send(st.usbOut[0]) === false) return;
        st.usbOut.shift();
    }
}

function flushOut() {
    const now = Date.now();
    if (st.recheck.length && st.recheck[0].at <= now) {
        const due = st.recheck.filter(r => r.at <= now);
        st.recheck = st.recheck.filter(r => r.at > now);
        for (const r of due) if (!st.live.has(r.ch * 128 + r.note)) st.out.push([0x28, 0x80 | r.ch, r.note, 0]);
    }
    for (let n = 0; n < OUT_PER_TICK && st.out.length; n++) move_midi_inject_to_move(st.out.shift());
    flushUsb();
}

/* Shift+Delete: every note off on the chord and bass channels, in case anything still hangs. */
function panic() {
    allNotesOff();
    stopHeld();
    st.player = null;
    const chans = [...new Set([chordRoute().ch, bassRoute().ch, bassRecordRoute().ch])];
    for (const ch of chans) {
        st.out.push([0x2b, 0xb0 | ch, 123, 0]);
        for (let n = 0; n < 128; n++) st.out.push([0x28, 0x80 | ch, n, 0]);
    }
    if (toUsb()) for (const ch of [0, 1]) st.usbOut.push([0x0b, 0xb0 | ch, 123, 0]);
    st.live.clear();
    st.usbLive.clear();
    toast('ALL NOTES OFF', 'CH ' + chans.map(c => c + 1).join(' + ') + (toUsb() ? ' + USB' : ''));
}

function releasePad(pad) {
    st.queue = st.queue.filter(e => e.pad !== pad);
    const list = st.sounding.get(pad);
    if (list) list.forEach(n => { if (n.on) noteOff(n.ch, n.note); });
    st.sounding.delete(pad);
    if (st.arp && st.arp.pad === pad) stopArp();
}

function allNotesOff() {
    st.queue = [];
    st.chordLoop = null;
    stopArp();
    for (const pad of [...st.sounding.keys()]) releasePad(pad);
}

/* How a chord is played: the global knobs, overridden by whatever a step sets for itself. */
function perfFor(m) {
    const own = k => (m && m[k] != null ? m[k] : null);
    return {
        mode: own('mode') ?? cfg.mode, rate: own('rate') ?? cfg.rate, strumMs: own('strumMs') ?? cfg.strumMs,
        spread: own('spread') ?? cfg.spread, octaves: own('octaves') ?? cfg.octaves, harmony: own('harmony') ?? cfg.harmony,
        feel: own('feel') ?? cfg.feel, bass: own('bassOn') ?? cfg.bass,
        gate: own('gate') ?? cfg.gate, vol: (own('vol') ?? 100) * cfg.vol / 10000,
        strumDir: own('strumDir') ?? cfg.strumDir,
        strumMove: own('strumMove') ?? cfg.strumMove,
        strumCurve: own('strumCurve') ?? cfg.strumCurve,
        strumRamp: own('strumRamp') ?? cfg.strumRamp,
        strumSeed: own('strumSeed') ?? cfg.strumSeed,
        swing: own('swing') ?? cfg.swing,
        prob: own('prob') ?? cfg.prob,
        beats: own('beats') ?? cfg.beats,
        loopChord: own('loopChord') ?? cfg.loopChord,
        subMode: own('subMode') ?? cfg.subMode,
        slashMode: own('slashMode') ?? cfg.slashMode,
        eucl: m && Array.isArray(m.eucl) && m.eucl.length > 0 ? normalizeEucl(m.eucl) : cfg.eucl
    };
}

function passesProb(prob = cfg.prob) {
    if (prob >= 100) return true;
    if (prob <= 0) return false;
    return Math.random() * 100 < prob;
}

function pickOther(count, last) {
    if (count <= 1) return 0;
    const n = Math.floor(Math.random() * (count - 1));
    return last >= 0 && n >= last ? n + 1 : n;
}

function feelVel(vel, perf) {
    const v = vel * perf.vol;
    if (!perf.feel) return clamp(Math.round(v), 1, 127);
    const spread = perf.feel / 10;
    // Noticeable humanization: swings velocity down to ~35% and up to ~135% at max Feel.
    const factor = 1 - spread * 0.62 + Math.random() * spread * 0.92;
    return clamp(Math.round(v * factor), 1, 127);
}

/* Note-ons go through the queue so Strum (with direction, movement, curve, ramp) and Slop can spread them out. */
function playNotes(pad, notes, vel, ch, spread, perf, opts = {}) {
    const now = Date.now();
    const list = st.sounding.get(pad) || [];
    const syncStrum = spread && perf.mode === M_SYNC_STRUM;
    const strum = opts.forceStrum || (spread && (perf.mode === M_STRUM || syncStrum));
    if (strum) {
        let dirIdx = opts.dir != null ? opts.dir : (perf.strumDir ?? cfg.strumDir);
        if (dirIdx === 10) dirIdx = st.lastRandDir = pickOther(10, st.lastRandDir);
        const curveRandIdx = STRUM_CURVES.length - 1;
        const baseCurve = perf.strumCurve ?? cfg.strumCurve;
        const curveIdx = baseCurve === curveRandIdx ? (st.lastRandCurve = pickOther(curveRandIdx, st.lastRandCurve)) : baseCurve;
        const rampRandIdx = STRUM_RAMPS.length - 1;
        const baseRamp = perf.strumRamp ?? cfg.strumRamp;
        const rampIdx = baseRamp === rampRandIdx ? (st.lastRandRamp = pickOther(rampRandIdx, st.lastRandRamp)) : baseRamp;
        const altDown = dirIdx === 2 ? (st.strumDown = !st.strumDown) : dirIdx === 1;
        const seedVal = perf.strumSeed ?? cfg.strumSeed;
        const seed = (notes[0] || 0) * 131 + seedVal * 31 + notes.length * 7;
        const seq = orderStrumNotes(notes, dirIdx, perf.strumMove ?? cfg.strumMove, seed, altDown);
        if (opts.reverse) seq.reverse();
        const maxSpan = opts.maxSpanMs || 16000;
        let rawSpan = opts.spanMs != null ? opts.spanMs : (syncStrum ? stepMs(perf) : (seq.length - 1) * perf.strumMs);
        if (opts.spanMs == null && cfg.velStrum) {
            const nv = clamp(vel, 1, 127) / 127;
            const speedMul = cfg.velStrum === 1 ? (2.5 - nv * 2.25) : (0.25 + nv * 2.25);
            rawSpan *= speedMul;
        }
        const spanMs = Math.min(maxSpan, Math.max(0, rawSpan));
        const velScale = opts.velScale != null ? opts.velScale : 1;
        const jitterMax = perf.feel ? perf.feel * 2.5 : 0;
        const isSplit = dirIdx === 9 && seq.length > 1 && !opts.reverse;
        const splitGap = isSplit ? (syncStrum ? Math.min(24, spanMs * 0.3) : 24) : 0;
        seq.forEach((note, i) => {
            if (spread && !opts.forceStrum && (perf.prob <= 0 || (i > 0 && !passesProb(perf.prob)))) return;
            let dt;
            if (isSplit) {
                dt = i === 0 ? 0 : Math.min(maxSpan, splitGap + curveOffset(i - 1, seq.length - 1, Math.max(0, spanMs - splitGap), curveIdx));
            } else {
                dt = curveOffset(i, seq.length, spanMs, curveIdx);
            }
            if (jitterMax && i > 0) dt = Math.max(0, dt + (Math.random() * 2 - 1) * jitterMax);
            const ramped = vel * velScale * rampFactor(i, seq.length, rampIdx);
            const v = feelVel(ramped, perf);
            const entry = { ch, note, on: false };
            st.queue.push({ at: now + dt, pad, ch, note, vel: v, entry });
            list.push(entry);
        });
        st.sounding.set(pad, list);
        return;
    }
    notes.forEach((note, i) => {
        if (spread && (perf.prob <= 0 || (i > 0 && !passesProb(perf.prob)))) return;
        let dt = 0, v = feelVel(vel, perf);
        if (spread && perf.mode === M_SLOP) { dt = Math.random() * 45; v = clamp(Math.round(v * (0.75 + Math.random() * 0.4)), 1, 127); }
        const entry = { ch, note, on: false };
        st.queue.push({ at: now + dt, pad, ch, note, vel: v, entry });
        list.push(entry);
    });
    st.sounding.set(pad, list);
}

function flushQueue() {
    const now = Date.now();
    if (!st.queue.length) return;
    const due = st.queue.filter(e => e.at <= now);
    if (!due.length) return;
    st.queue = st.queue.filter(e => e.at > now);
    due.forEach(e => {
        noteOn(e.ch, e.note, e.vel);
        e.entry.on = true;
    });
}

/* ---------- arp and pulse, on Move's tempo ---------- */

function beatMs() { return 60000 / Math.max(20, st.tempo); }
function stepMs(perf) {
    const r = RATES[perf.rate];
    const beats = r[1] === 'bar' ? st.beatsPerBar : r[1] === '2bar' ? st.beatsPerBar * 2 : r[1];
    return beatMs() * beats;
}
function isArpMode(perf = cfg) { return perf.mode === M_ARP || perf.mode === M_PULSE; }
function isEuclidMode(perf = cfg) { return perf.mode === M_EUCL_RHYTHM || perf.mode === M_EUCL_METER; }
function usesRate(perf = cfg) { return isArpMode(perf) || perf.mode === M_SYNC_STRUM || isEuclidMode(perf); }

function resolveArpParams(notes, perf, altDown = false, voicingCtx = null) {
    const seedVal = perf.strumSeed ?? cfg.strumSeed;
    const seed = (notes[0] || 0) * 131 + seedVal * 31 + notes.length * 7;
    const spreadRandIdx = VOICINGS.length - 1;
    const spreadIdx = perf.spread === spreadRandIdx
        ? (st.lastRandSpread = pickOther(spreadRandIdx, st.lastRandSpread))
        : perf.spread;
    const octIdx = perf.octaves ?? cfg.octaves;
    const voiced = applyVoicing(notes, spreadIdx, voicingCtx);
    const stacked = stackOctaves(voiced, octIdx);
    const dirRandIdx = STRUM_DIRS.length - 1;
    const baseDir = perf.strumDir ?? cfg.strumDir;
    const dirIdx = baseDir === dirRandIdx
        ? (st.lastRandDir = pickOther(dirRandIdx, st.lastRandDir))
        : baseDir;
    const curveRandIdx = STRUM_CURVES.length - 1;
    const baseCurve = perf.strumCurve ?? cfg.strumCurve;
    const curveIdx = baseCurve === curveRandIdx
        ? (st.lastRandCurve = pickOther(curveRandIdx, st.lastRandCurve))
        : baseCurve;
    const rampRandIdx = STRUM_RAMPS.length - 1;
    const baseRamp = perf.strumRamp ?? cfg.strumRamp;
    const rampIdx = baseRamp === rampRandIdx
        ? (st.lastRandRamp = pickOther(rampRandIdx, st.lastRandRamp))
        : baseRamp;
    const seq = orderStrumNotes(stacked, dirIdx, perf.strumMove ?? cfg.strumMove, seed, dirIdx === 2 ? altDown : dirIdx === 1);
    return { notes: seq.length ? seq : stacked, spreadIdx, octIdx, dirIdx, curveIdx, rampIdx };
}

function arpNotes(notes, perf, altDown = false, voicingCtx = null) {
    return resolveArpParams(notes, perf, altDown, voicingCtx).notes;
}

/* `bass` ({ch, note}) pulses along with the chord in Pulse, so the bass drives with it. */
function startArp(pad, notes, vel, ch, perf, bass = null, voicingCtx = null) {
    stopArp();
    const resolved = perf.mode === M_PULSE
        ? { notes: notes.slice(), spreadIdx: 0, octIdx: 0, dirIdx: 0, curveIdx: 0, rampIdx: 0 }
        : resolveArpParams(notes, perf, false, voicingCtx);
    st.arp = {
        pad, base: notes, notes: resolved.notes, ch, vel, perf, bass, bassOn: false, voicingCtx,
        spreadIdx: resolved.spreadIdx, octIdx: resolved.octIdx, dirIdx: resolved.dirIdx, curveIdx: resolved.curveIdx, rampIdx: resolved.rampIdx,
        altDown: false, i: 0, k: 0, next: Date.now(), on: [], offAt: 0
    };
}

function arpOff(a) {
    if (a.kind === 'euclid') {
        a.lanes.forEach(l => {
            l.on.forEach(n => noteOff(a.ch, n));
            l.on = [];
        });
        return;
    }
    a.on.forEach(n => noteOff(a.ch, n));
    a.on = [];
    if (a.bassOn) { noteOff(a.bass.ch, a.bass.note); a.bassOn = false; }
}

function stopArp() {
    if (!st.arp) return;
    arpOff(st.arp);
    st.arp = null;
}

function euclidOrderedNotes(stacked, laneCfg, seedVal, altDown = false) {
    const dirRandIdx = STRUM_DIRS.length - 1;
    const baseDir = laneCfg.dir ?? 0;
    const dirIdx = baseDir === dirRandIdx
        ? pickOther(dirRandIdx, -1)
        : clamp(baseDir, 0, STRUM_DIRS.length - 1);
    const seed = (stacked[0] || 0) * 131 + seedVal * 31 + stacked.length * 7;
    const seq = orderStrumNotes(stacked, dirIdx, 0, seed, dirIdx === 2 ? altDown : dirIdx === 1);
    return seq.length ? seq : stacked;
}

function euclidBaseChord(notes, perf, voicingCtx) {
    const spreadRandIdx = VOICINGS.length - 1;
    const spreadIdx = perf.spread === spreadRandIdx
        ? (st.lastRandSpread = pickOther(spreadRandIdx, st.lastRandSpread))
        : perf.spread;
    const octIdx = perf.octaves ?? cfg.octaves;
    const voiced = applyVoicing(notes, spreadIdx, voicingCtx);
    const stacked = stackOctaves(voiced, octIdx);
    const sortedAsc = [...stacked].sort((x, y) => x - y);
    const rootPc = voicingCtx && voicingCtx.pc != null ? pcOf(voicingCtx.pc) : (sortedAsc.length ? pcOf(sortedAsc[0]) : 0);
    const rootNote = sortedAsc.find(n => pcOf(n) === rootPc) ?? sortedAsc[0] ?? 60;
    return { stacked, sortedAsc, rootNote, spreadIdx, octIdx };
}

function euclidHitNotes(l, lc, sortedAsc, rootNote, laneIdx) {
    const ord = l.notes;
    const N = ord.length;
    if (!N) return [];
    const mode = clamp(lc.noteMode ?? 0, 0, EUCL_NOTE_MODES.length - 1);
    const unique = arr => [...new Set(arr.map(n => clamp(n, 0, 127)))];
    const voiceBase = ord[laneIdx % N];
    const voice = clamp(laneIdx >= N ? voiceBase + 12 : voiceBase, 0, 127);

    switch (mode) {
        case 0: return [voice];                                               // VOICE
        case 1: return [clamp(voice - 12, 0, 127)];                           // VOICE -1 OCT
        case 2: return [clamp(voice + 12, 0, 127)];                           // VOICE +1 OCT
        case 3: return [clamp(rootNote, 0, 127)];                             // ROOT
        case 4: return [sortedAsc[0]];                                        // LOWEST
        case 5: return [sortedAsc[sortedAsc.length - 1]];                     // HIGHEST
        case 6: {                                                             // ROUND
            const n = ord[l.noteIdx % N];
            l.noteIdx = (l.noteIdx + 1) % N;
            return [n];
        }
        case 7: {                                                             // ROUND -1 OCT
            const n = clamp(ord[l.noteIdx % N] - 12, 0, 127);
            l.noteIdx = (l.noteIdx + 1) % N;
            return [n];
        }
        case 8: {                                                             // ROUND +1 OCT
            const n = clamp(ord[l.noteIdx % N] + 12, 0, 127);
            l.noteIdx = (l.noteIdx + 1) % N;
            return [n];
        }
        case 9: {                                                             // WINDOW 2
            const w = unique([ord[laneIdx % N], ord[(laneIdx + 1) % N]]);
            const n = w[l.noteIdx % w.length];
            l.noteIdx = (l.noteIdx + 1) % w.length;
            return [n];
        }
        case 10: {                                                            // WINDOW 3
            const w = unique([ord[laneIdx % N], ord[(laneIdx + 1) % N], ord[(laneIdx + 2) % N]]);
            const n = w[l.noteIdx % w.length];
            l.noteIdx = (l.noteIdx + 1) % w.length;
            return [n];
        }
        case 11: {                                                            // PING PONG
            if (N === 1) return [ord[0]];
            const idx = clamp(l.noteIdx, 0, N - 1);
            const n = ord[idx];
            if (idx >= N - 1) l.ppDir = -1;
            else if (idx <= 0) l.ppDir = 1;
            l.noteIdx = clamp(idx + (l.ppDir || 1), 0, N - 1);
            return [n];
        }
        case 12: {                                                            // LEAP (every other tone)
            const n = ord[l.noteIdx % N];
            l.noteIdx = (l.noteIdx + 2) % N;
            return [n];
        }
        case 13: {                                                            // CALL/RESP (voice <-> root)
            const n = (l.noteIdx++ % 2 === 0) ? voice : clamp(rootNote, 0, 127);
            return [n];
        }
        case 14: return unique(sortedAsc);                                    // FULL CHORD
        case 15: {                                                            // SHELL (root + 3rd + 7th/top)
            if (sortedAsc.length <= 2) return unique(sortedAsc);
            return unique([sortedAsc[0], sortedAsc[1], sortedAsc[sortedAsc.length - 1]]);
        }
        case 16: return unique([ord[laneIdx % N], ord[(laneIdx + 1) % N]]);   // DYAD
        case 17: return unique([voice, clamp(voice + 12, 0, 127)]);           // OCT PAIR
        case 18: return [ord[Math.floor(Math.random() * N)]];                 // RANDOM
        case 19: {                                                            // WALK (±1 step)
            const stepDir = Math.random() < 0.5 ? -1 : 1;
            l.noteIdx = ((l.noteIdx + stepDir) % N + N) % N;
            return [ord[l.noteIdx]];
        }
        case 20: {                                                            // DRIFT (mostly stay, occasional ±1)
            const r = Math.random();
            if (r < 0.15) l.noteIdx = ((l.noteIdx - 1) % N + N) % N;
            else if (r > 0.85) l.noteIdx = (l.noteIdx + 1) % N;
            return [ord[l.noteIdx % N]];
        }
        default: return [voice];
    }
}

function euclidStepMs(laneCfg, perf) {
    const factor = EUCL_TIMINGS[clamp(laneCfg.timing, 0, EUCL_TIMINGS.length - 1)][1];
    if (perf.mode === M_EUCL_RHYTHM) {
        return Math.max(20, (stepMs(perf) * 4 * factor) / Math.max(1, laneCfg.steps));
    }
    return Math.max(20, stepMs(perf) * factor);
}

function buildEuclidLaneState(laneCfg, stacked, seedVal, laneIdx, now, prevLane = null) {
    const pattern = euclidPattern(laneCfg.steps, laneCfg.events, laneCfg.rot);
    const altDown = prevLane ? !!prevLane.altDown : false;
    const notes = euclidOrderedNotes(stacked, laneCfg, seedVal, altDown);
    if (prevLane) {
        return {
            ...prevLane,
            pattern,
            notes,
            steps: laneCfg.steps,
            events: laneCfg.events,
            step: prevLane.step % Math.max(1, laneCfg.steps)
        };
    }
    return {
        idx: laneIdx,
        pattern,
        notes,
        steps: laneCfg.steps,
        events: laneCfg.events,
        step: 0,
        ev: 0,
        noteIdx: laneCfg.noteMode >= 6 && laneCfg.noteMode <= 8 ? laneIdx : 0,
        ppDir: 1,
        altDown: false,
        k: 0,
        next: now,
        on: [],
        offAt: 0
    };
}

function startEuclid(pad, notes, vel, ch, perf, voicingCtx = null) {
    stopArp();
    const now = Date.now();
    const bc = euclidBaseChord(notes, perf, voicingCtx);
    const seedVal = perf.strumSeed ?? cfg.strumSeed;
    const euclCfg = cloneEucl(perf.eucl || cfg.eucl);
    const resetBeats = perf.beats != null ? perf.beats : cfg.beats;
    const lanes = euclCfg.map((lc, li) => buildEuclidLaneState(lc, bc.stacked, seedVal, li, now));
    st.arp = {
        kind: 'euclid',
        pad, base: notes, notes: bc.sortedAsc, stacked: bc.stacked, sortedAsc: bc.sortedAsc, rootNote: bc.rootNote,
        ch, vel, perf, voicingCtx,
        spreadIdx: bc.spreadIdx, octIdx: bc.octIdx,
        curveIdx: perf.strumCurve ?? cfg.strumCurve,
        rampIdx: perf.strumRamp ?? cfg.strumRamp,
        euclCfg, resetBeats,
        lanes,
        resetAt: resetBeats > 0 ? now + resetBeats * beatMs() : 0
    };
}

function tickEuclid(a) {
    const now = Date.now();
    const resetBeats = a.resetBeats != null ? a.resetBeats : cfg.beats;
    if (resetBeats > 0 && a.resetAt && now >= a.resetAt) {
        a.lanes.forEach(l => {
            l.on.forEach(n => noteOff(a.ch, n));
            l.on = [];
            l.offAt = 0;
            l.step = 0;
            l.ev = 0;
            l.k = 0;
            l.next = now;
        });
        a.resetAt = now + resetBeats * beatMs();
    }
    const gate = clamp(a.perf.gate != null ? a.perf.gate : cfg.gate, 0.1, 0.98);
    const euclCfg = a.euclCfg || cfg.eucl;
    const seedVal = a.perf.strumSeed ?? cfg.strumSeed;
    for (let li = 0; li < a.lanes.length; li++) {
        const l = a.lanes[li];
        const lc = euclCfg[li];
        if (!lc) continue;
        if (l.on.length && l.offAt && now >= l.offAt) {
            l.on.forEach(n => noteOff(a.ch, n));
            l.on = [];
            l.offAt = 0;
        }
        if (now < l.next) continue;
        const baseStep = euclidStepMs(lc, a.perf);
        const sw = SWINGS[clamp(lc.swing ?? 0, 0, SWINGS.length - 1)] / 100;
        const stepLen = 2 * baseStep * (l.k++ % 2 ? 1 - sw : sw);
        const hit = l.pattern[l.step % l.pattern.length];
        const prob = lc.prob != null ? lc.prob : 100;
        if (hit && l.notes.length && passesProb(prob)) {
            if (l.on.length) { l.on.forEach(n => noteOff(a.ch, n)); l.on = []; }
            const hitNotes = euclidHitNotes(l, lc, a.sortedAsc || l.notes, a.rootNote ?? l.notes[0], li);
            if (lc.dir === 2 && l.ev === 0 && l.step === 0) {
                l.altDown = !l.altDown;
                l.notes = euclidOrderedNotes(a.stacked || a.sortedAsc, lc, seedVal, l.altDown);
            }
            const totalEv = Math.max(1, l.events);
            const evIdx = l.ev % totalEv;
            const curveBoost = a.curveIdx === 0 || totalEv <= 1
                ? 1
                : clamp(0.75 + 0.5 * (curveOffset(evIdx + 1, totalEv + 1, 1, a.curveIdx) - curveOffset(evIdx, totalEv + 1, 1, a.curveIdx)) * totalEv, 0.6, 1.3);
            const ramped = a.vel * rampFactor(evIdx, totalEv, a.rampIdx) * curveBoost;
            const vel = feelVel(ramped, a.perf);
            for (const n of hitNotes) noteOn(a.ch, n, vel);
            l.on = hitNotes;
            l.offAt = now + Math.max(15, stepLen * gate);
            l.ev = (l.ev + 1) % totalEv;
        }
        l.step = (l.step + 1) % Math.max(1, l.steps);
        const jitter = a.perf.feel ? (Math.random() * 2 - 1) * a.perf.feel * 2 : 0;
        l.next += Math.max(15, stepLen + jitter);
        if (l.next < now) l.next = now + baseStep;
    }
}

function tickArp() {
    const a = st.arp;
    if (!a) return;
    if (a.kind === 'euclid') { tickEuclid(a); return; }
    const now = Date.now();
    if ((a.on.length || a.bassOn) && a.offAt && now >= a.offAt) arpOff(a);
    if (now < a.next) return;
    /* Swing lengthens every first step of a pair and shortens the second. */
    const sw = SWINGS[a.perf.swing ?? cfg.swing] / 100;
    const baseLen = 2 * stepMs(a.perf) * (a.k++ % 2 ? 1 - sw : sw);
    const gate = clamp(a.perf.gate != null ? a.perf.gate : cfg.gate, 0.1, 0.98);
    const prob = a.perf.prob != null ? a.perf.prob : cfg.prob;
    if (a.perf.mode === M_PULSE) {
        arpOff(a);
        if (passesProb(prob)) {
            a.on = a.base.slice();
            a.on.forEach(n => noteOn(a.ch, n, feelVel(a.vel, a.perf)));
            if (a.bass) { noteOn(a.bass.ch, a.bass.note, feelVel(a.vel, a.perf)); a.bassOn = true; }
            a.offAt = now + Math.max(15, baseLen * Math.min(gate, 0.9));
        }
        a.next += baseLen;
    } else {
        arpOff(a);
        if (!a.notes.length) { a.next = now + baseLen; return; }
        const N = a.notes.length;
        const idx = a.i % N;
        const n = a.notes[idx];
        const warp = a.curveIdx === 0 || N <= 1
            ? 1
            : clamp(0.45 + Math.abs(curveOffset(idx + 1, N + 1, N, a.curveIdx) - curveOffset(idx, N + 1, N, a.curveIdx)) * 0.55, 0.35, 2.2);
        const len = baseLen * warp;
        if (passesProb(prob)) {
            const ramped = a.vel * rampFactor(idx, N, a.rampIdx);
            noteOn(a.ch, n, feelVel(ramped, a.perf));
            a.on = [n];
            a.offAt = now + Math.max(15, len * gate);
        }
        a.i++;
        if (a.i >= N) {
            a.i = 0;
            if (a.dirIdx === 2) {
                a.altDown = !a.altDown;
                const voiced = applyVoicing(a.base, a.spreadIdx || 0, a.voicingCtx);
                a.notes = orderStrumNotes(stackOctaves(voiced, a.octIdx || 0), 2, a.perf.strumMove ?? cfg.strumMove, (a.base[0] || 0) * 131 + (a.perf.strumSeed ?? cfg.strumSeed) * 31 + a.base.length * 7, a.altDown);
            }
        }
        const jitter = a.perf.feel ? (Math.random() * 2 - 1) * a.perf.feel * 2 : 0;
        a.next += Math.max(15, len + jitter);
    }
    /* Catch up without bursting if a tick ran late. */
    if (a.next < now) a.next = now + baseLen;
}

/* ---------- chords ---------- */

function padInfo(row, col) { return padChord(st.keyRoot, st.scale, st.turn, row, col); }
const pcOf = n => ((n % 12) + 12) % 12;

/*
 * Modifiers combine one per group:
 *   Row 4 (top, ids 0..7):  add9, add11, add13, #11, b9, #9, b13, +1 semitone
 *   Row 3 (ids 8..15):      sus2, sus4, 6, maj7, 7, dim, aug, -1 semitone
 * The newest press wins its group.
 */
const typeGroup = id => ALL_MODS[id][3];
const withType = (cols, col) => cols.filter(c => typeGroup(c) !== typeGroup(col)).concat(col);

function activeTypes() {
    const last = {};
    for (const c of st.stuckTypes.concat(st.heldTypes)) last[typeGroup(c)] = c;
    return Object.values(last);
}

function heldTypeValues(basePc, baseQ) {
    const types = activeTypes();
    const trId = types.find(c => ALL_MODS[c][0] === 'tr');
    const pc = trId != null && basePc !== undefined ? basePc + ALL_MODS[trId][1] : basePc;
    const qType = types.find(c => ALL_MODS[c][0] === 'q');
    const ext = [];
    for (const c of types) {
        if (ALL_MODS[c][0] === 'e') ext.push(ALL_MODS[c][1]);
    }
    return {
        pc,
        baseQ,
        q: qType != null ? ALL_MODS[qType][1] : baseQ,
        ext: [...new Set(ext)]
    };
}

/* Voicing (note placement) then octave stacking (1-5 octaves or harp spread). */
function spreadNotes(notes, perf, voicingCtx = null) {
    if (perf.mode === M_ARP || isEuclidMode(perf)) return notes;
    const randIdx = VOICINGS.length - 1;
    const sp = perf.spread === randIdx ? (st.lastRandSpread = pickOther(randIdx, st.lastRandSpread)) : perf.spread;
    const octIdx = perf.octaves ?? cfg.octaves;
    const voiced = sp ? applyVoicing(notes, sp, voicingCtx) : notes;
    return octIdx ? stackOctaves(voiced, octIdx) : voiced;
}

function startChordLoop(pad, outNotes, vel, ch, perf, bass) {
    const beats = pad >= 32 && pad < 48 && st.mems[pad - 32] ? memBeats(st.mems[pad - 32]) : memBeats(null);
    const period = beats * beatMs();
    const now = Date.now();
    const g = perf.gate != null ? perf.gate : cfg.gate;
    st.chordLoop = {
        pad, outNotes, vel, ch, perf, bass, beats,
        next: now + period,
        offAt: g < 1 ? now + Math.max(20, period * g) : 0
    };
}

function tickChordLoop() {
    const l = st.chordLoop;
    if (!l) return;
    const loopOn = l.perf.loopChord != null ? l.perf.loopChord : cfg.loopChord;
    if (!loopOn || cfg.sound === S_MUTED || st.bounce || st.player || !st.rootDown) {
        st.chordLoop = null;
        return;
    }
    const now = Date.now();
    if (l.offAt && now >= l.offAt) {
        releasePad(l.pad);
        l.offAt = 0;
    }
    if (now < l.next) return;
    releasePad(l.pad);
    const gate = l.perf.gate != null ? l.perf.gate : cfg.gate;
    const perf = { ...l.perf, gate };
    if (l.outNotes.length) playNotes(l.pad, l.outNotes, l.vel, l.ch, true, perf);
    if (l.bass) playNotes(l.pad, [l.bass.note], l.vel, l.bass.ch, false, perf);
    const beats = l.pad >= 32 && l.pad < 48 && st.mems[l.pad - 32] ? memBeats(st.mems[l.pad - 32]) : memBeats(null);
    const period = beats * beatMs();
    l.beats = beats;
    l.next += period;
    if (l.next < now) l.next = now + period;
    l.offAt = gate < 1 ? now + Math.max(20, period * gate) : 0;
}

/* Sound a chord (from a chord pad, a step or the player) and make it the held chord. */
function soundChord(pad, c, vel, perf = perfFor(null)) {
    st.chordLoop = null;
    if (st.rootPad !== pad && (st.rootDown || st.latched)) releasePad(st.rootPad);
    releasePad(pad);
    st.rootPad = pad; st.rootDown = true; st.latched = false; st.rootVel = vel;
    const vCtx = { keyRoot: st.keyRoot, oct: c.oct ?? st.oct, pc: c.pc, q: c.q };
    const notes = spreadNotes(c.notes, perf, vCtx);
    st.notes = notes; st.bassNote = c.bass; st.name = c.name; st.prev = c.notes;
    st.armNotes = notes;
    st.cur = { pc: c.pc, q: c.baseQ || c.q };
    st.bassOn = perf.bass;
    const parts = st.bounce ? st.bounce.parts : { chords: true, bass: true };
    if (cfg.sound !== S_MUTED) {
        const ch = chordRoute().ch;
        const route = st.bounce ? bassRecordRoute() : bassRoute();
        const bass = parts.bass && perf.bass && !route.off ? { ch: route.ch, note: c.bass } : null;
        if (perf.mode === M_PULSE && (parts.chords || bass)) startArp(pad, parts.chords ? notes : [], vel, ch, perf, bass, vCtx);
        else {
            let outNotes = [];
            if (parts.chords) {
                if (isEuclidMode(perf)) startEuclid(pad, notes, vel, ch, perf, vCtx);
                else if (isArpMode(perf)) startArp(pad, notes, vel, ch, perf, null, vCtx);
                else {
                    outNotes = notes;
                    playNotes(pad, outNotes, vel, ch, true, perf);
                }
            }
            if (bass) playNotes(pad, [bass.note], vel, bass.ch, false, perf);
            const shouldLoop = perf.loopChord != null ? perf.loopChord : cfg.loopChord;
            if (shouldLoop && !st.bounce && !st.player && !isArpMode(perf) && !isEuclidMode(perf) && pad !== PLAYER_PAD && (outNotes.length || bass)) {
                startChordLoop(pad, outNotes, vel, ch, perf, bass);
            }
        }
    }
    st.dirty = true;
}

/* A released chord keeps ringing in Hold, until the next chord or the same pad again. */
function releaseChord(pad) {
    if (pad !== st.rootPad || !st.rootDown) { releasePad(pad); st.dirty = true; return; }
    if (cfg.sound === S_HOLD) { st.latched = true; st.dirty = true; return; }
    st.chordLoop = null;
    st.rootDown = false;
    st.stuckTypes = [];
    st.subStick = false; st.slashStick = false;
    if (!st.subDown) st.subOn = false;
    if (!st.slashDown) { st.slashOn = false; st.slashStep = 0; }
    releasePad(pad);
    st.dirty = true;
}

function stopHeld() {
    st.chordLoop = null;
    if (st.rootPad >= 0) releasePad(st.rootPad);
    st.rootDown = false; st.latched = false;
    st.stuckTypes = [];
    st.subStick = false; st.slashStick = false;
    if (!st.subDown) st.subOn = false;
    if (!st.slashDown) { st.slashOn = false; st.slashStep = 0; }
    st.dirty = true;
}

function harmonyCtx() {
    return { harmony: cfg.harmony, keyRoot: st.keyRoot, scale: st.scale };
}

function playChordPad(i, vel) {
    if (st.latched && i === st.rootPad && !st.typesDown.length) { stopHeld(); return; }
    /* A colour still held down carries over to the next chord, even one it was tapped onto the last. */
    const p = padInfo(i >> 3, i & 7);
    if (cfg.keyLock && !p.inKey) return;
    if (i !== st.rootPad) {
        st.stuckTypes = [];
        st.heldTypes = st.typesDown.slice();
        if (!st.subStick) st.subOn = st.subDown;
        if (st.subDown) st.subPick = Math.floor(Math.random() * 1000);
        if (!st.slashStick) {
            st.slashOn = st.slashDown;
            if (st.slashDown) {
                st.slashStep = (cfg.slashMode === 0 || cfg.slashMode === 7) ? 1 : 0;
                st.slashPick = Math.floor(Math.random() * 1000);
            } else st.slashStep = 0;
        }
    }
    const t = heldTypeValues(p.pc, p.q);
    let m = { pc: t.pc, baseQ: t.baseQ, q: t.q, ext: t.ext, oct: st.oct, voicing: st.voicing, open: false, bassDeg: 0 };
    if (st.subOn) m = applySub(m, cfg.subMode, st.keyRoot, st.scale, st.subPick);
    if (st.slashOn) m = { ...m, slashPc: slashBassPc(m, cfg.slashMode, st.slashStep, st.keyRoot, st.slashPick) };
    if (cfg.smooth && st.prev) m.voicing = smoothVoicing(m, st.prev);
    const c = renderChord(m, harmonyCtx());
    st.last = { ...c, vel: Math.max(vel, MIN_SAVED_VEL) };
    soundChord(i, c, vel);
}

/* Rebuild the held pad chord after a type pad, inversion, octave or spread change. */
function replayHeld() {
    const strikePad = cfg.strike && st.rootPad >= 24 && st.rootPad < 32;
    if (st.rootDown && (st.rootPad < 16 || strikePad)) {
        const latched = st.latched;
        st.latched = false;
        st.prev = null;
        if (strikePad) strike(st.rootPad, st.rootVel); else playChordPad(st.rootPad, st.rootVel);
        st.latched = latched;
    }
    st.dirty = true;
}

/* The strum row plays the sounding chord, and stays on the last one (or the picked one) after it is let go. */
function strumTones() {
    if (st.rootDown && st.notes.length) return st.notes;
    return st.armNotes;
}

/* True when every note of the chord is in the Set's scale. */
function chordInKey(pc, q, ext) {
    return [...QUAL[q], ...ext.map(e => EXT[e])].every(i => st.scale.includes(pcOf(pc + i - st.keyRoot)));
}

function strikeBase() {
    if (!st.sel) return null;
    const types = activeTypes();
    const trId = types.find(c => ALL_MODS[c][0] === 'tr');
    const pc = trId != null ? st.sel.pc + ALL_MODS[trId][1] : st.sel.pc;
    const baseExt = types.filter(c => ALL_MODS[c][0] === 'e').map(c => ALL_MODS[c][1]);
    return { pc, q: st.sel.q, baseExt };
}

function strikeShape(col, base = strikeBase()) {
    const v = STRIKES[col], bq = base ? base.q : st.sel.q;
    const q = bq === 'dim' && v.q ? 'dim' : (v.q || bq);
    const hasNine = v.ext.includes('9');
    const baseExt = (base ? base.baseExt : []).filter(e => !(hasNine && (e === 'b9' || e === '#9')));
    return { q, ext: [...new Set([...baseExt, ...v.ext])] };
}

function pick(i) {
    const p = padInfo(i >> 3, i & 7);
    if (cfg.keyLock && !p.inKey) return;
    st.sel = { pad: i, pc: p.pc, q: p.q };
    const plain = renderChord({ pc: p.pc, q: p.q, ext: [], oct: st.oct, voicing: st.voicing }, harmonyCtx());
    st.name = plain.name + ' ?';
    st.armNotes = spreadNotes(plain.notes, perfFor(null), { keyRoot: st.keyRoot, oct: st.oct, pc: p.pc, q: p.q });
    st.dirty = true;
}

/* Top-row pad in pick-then-strike: play the picked chord in that pad's voicing. */
function strike(i, vel) {
    if (!st.sel) { toast('PICK A CHORD', 'THEN STRIKE THE TOP ROW'); return; }
    if (st.latched && i === st.rootPad) { stopHeld(); return; }
    const base = strikeBase();
    const shape = strikeShape(i & 7, base);
    const m = { pc: base.pc, baseQ: base.q, q: shape.q, ext: shape.ext, oct: st.oct, voicing: st.voicing, open: false, bassDeg: 0 };
    if (cfg.smooth && st.prev) m.voicing = smoothVoicing(m, st.prev);
    const c = renderChord(m, harmonyCtx());
    st.last = { ...c, vel: Math.max(vel, MIN_SAVED_VEL) };
    soundChord(i, c, vel);
}

/* ---------- steps: chord memories ---------- */

/* A pad brushed on the way to another can read 1; a step saved from that would be silent. */
const MIN_SAVED_VEL = 30;

/* A saved step plays at the velocity its chord was played with (steps from Capture have none). */
const memVel = (m, vel = 100) => (m && m.vel) || vel;

function memBeats(m) { return (m && m.beats) || cfg.beats || st.beatsPerBar; }

function beatsLabel(b) {
    if (b % st.beatsPerBar === 0) { const bars = b / st.beatsPerBar; return bars + (bars === 1 ? ' BAR' : ' BARS'); }
    return b + (b === 1 ? ' BEAT' : ' BEATS');
}

function nextBeats(cur, dir) {
    let i = STEP_BEATS.findIndex(b => b >= cur);
    if (i < 0) i = STEP_BEATS.length - 1;
    else if (STEP_BEATS[i] !== cur && dir < 0) i++;
    return STEP_BEATS[clamp(i + dir, 0, STEP_BEATS.length - 1)];
}

/* The chord before step s in playing order, for smooth voice-leading. */
function prevNotes(s) {
    const order = memOrder(), i = order.indexOf(s);
    if (i <= 0) return null;
    return st.mems[order[i - 1]].notes;
}

function setStep(s, m, title, value) {
    editMems(() => { st.mems[s] = m; });
    if (st.heldStep === s) soundChord(32 + s, m, memVel(m), perfFor(m));
    else toast(title || 'STEP ' + (s + 1) + ': ' + voicingLabel(m), value || m.name);
}

function stepDown(s, vel) {
    if (st.sample) {
        if (s % 2 === 0) {
            st.euclLane = s >> 1;
            st.toast = null;
            st.dirty = true;
        }
        return;
    }
    if (st.del) {
        if (st.mems[s]) { editMems(() => { st.mems[s] = null; }); toast('CLEARED', 'STEP ' + (s + 1)); }
        return;
    }
    if (st.shift) {
        if (!st.last) { toast('NOTHING YET', 'PLAY A CHORD'); return; }
        const chord = { ...st.last, ...snapshotPerf(st.mems[s] && st.mems[s].beats) };
        editMems(() => { st.mems[s] = chord; });
        st.stepTakes[s] = [];
        toast('SAVED ' + (s + 1), chord.name);
        return;
    }
    const m = st.mems[s];
    if (!m) return;
    st.heldStep = s;
    ownVolumeKnob(true);
    if (st.latched && st.rootPad === 32 + s) { stopHeld(); return; }
    soundChord(32 + s, m, memVel(m, vel), perfFor(m));
}

function stepUp(s) {
    if (st.sample && st.heldStep !== s) return;
    if (st.heldStep === s) { st.heldStep = -1; st.dirty = true; ownVolumeKnob(false); }
    releaseChord(32 + s);
}

/* Wheel on a held step: right is a new take on the chord, left goes back through earlier takes. */
function turnStep(s, dir) {
    const m = st.mems[s];
    if (!m) return;
    const takes = st.stepTakes[s] || (st.stepTakes[s] = []);
    if (dir > 0) {
        takes.push(m);
        if (takes.length > 40) takes.shift();
        setStep(s, varyChord(m, st.keyRoot, prevNotes(s)));
    } else if (takes.length) setStep(s, takes.pop());
    else toast('STEP ' + (s + 1), 'FIRST TAKE');
}

function plainStep(s) {
    const m = st.mems[s];
    if (!m) return;
    const plain = { ...m, q: m.baseQ || m.q, ext: [], open: false, bassDeg: 0, voicing: 0 };
    plain.voicing = smoothVoicing(plain, prevNotes(s));
    (st.stepTakes[s] || (st.stepTakes[s] = [])).push(m);
    setStep(s, renderChord(plain), 'STEP ' + (s + 1) + ': PLAIN');
}


function stepOctave(s, dir) {
    const m = st.mems[s];
    setStep(s, renderChord({ ...m, oct: clamp((m.oct || 0) + dir, -2, 2) }));
}

/* Like a held step + -/+ on Move: the chord moves a semitone, keeping its shape. */
function stepSemitone(s, dir) {
    const m = st.mems[s];
    let pc = m.pc + dir, oct = m.oct || 0;
    if (pc > 11) { pc -= 12; oct++; }
    if (pc < 0) { pc += 12; oct--; }
    setStep(s, renderChord({ ...m, pc, oct: clamp(oct, -2, 2) }));
}

/* -/+ on a held step: a tap is a semitone, a long press an octave (fired from tick). */
function plusMinusDown(dir) {
    if (st.heldStep >= 0 && st.mems[st.heldStep]) { st.plusMinus = { dir, at: Date.now(), fired: false, step: st.heldStep }; return; }
    octave(dir);
}

function plusMinusUp() {
    const pm = st.plusMinus;
    st.plusMinus = null;
    if (pm && !pm.fired && st.mems[pm.step]) stepSemitone(pm.step, pm.dir);
}

function tickPlusMinus() {
    const pm = st.plusMinus;
    if (!pm || pm.fired || Date.now() - pm.at < LONG_PRESS_MS || !st.mems[pm.step]) return;
    pm.fired = true;
    stepOctave(pm.step, pm.dir);
}

/* Left/Right: the previous or next chord of the progression, like moving between bars on Move. */
function navigate(dir) {
    if (st.heldStep >= 0) { turnStep(st.heldStep, dir); return; }
    const order = playOrder();
    if (!order.length) { toast('PROGRESSION', 'SAVE CHORDS TO STEPS'); return; }
    const p = st.player;
    if (p && !p.waiting) { jumpRun(p, dir); return; }
    let i = order.indexOf(st.navStep);
    i = i < 0 ? (dir > 0 ? 0 : order.length - 1) : (i + dir + order.length) % order.length;
    st.navStep = order[i];
    soundChord(32 + st.navStep, st.mems[st.navStep], memVel(st.mems[st.navStep]), perfFor(st.mems[st.navStep]));
}

function navigateUp() {
    if (st.navStep >= 0 && !st.player) releaseChord(32 + st.navStep);
}

function octave(dir) {
    const was = st.oct;
    st.oct = clamp(st.oct + dir, -2, 2);
    /* Smooth voicing leads from the last chord, which would pull the next one back: move it too. */
    if (st.prev) st.prev = st.prev.map(n => n + 12 * (st.oct - was));
    toast('OCTAVE', signed(st.oct));
    replayHeld();
}

function undo() {
    if (!st.undo.length) { toast('UNDO', 'NOTHING TO UNDO'); return; }
    const back = st.undo.pop();
    st.mems = back.mems; st.range = back.range;
    st.memsAt = Date.now();
    toast('UNDO', 'STEPS RESTORED');
}

/* ---------- the player ---------- */

/* Shift+Play: just the progression, without Move's transport. */
/*
 * Move's clock, from Bloom's DSP (dsp/clock.c): beats since Move's transport started, or -1.
 * Reading it costs a round trip to the audio thread, so it is read every few ticks and
 * interpolated in between at the current tempo.
 */
const CLOCK_READ_TICKS = 12;

function readClock() {
    if (typeof host_module_get_param !== 'function') return;
    const raw = host_module_get_param('clock');
    if (!raw) { st.clock = null; return; }
    const [beat, bpm] = String(raw).split(' ').map(Number);
    if (!isFinite(beat)) return;
    st.clock = { beat, at: Date.now() };
    if (bpm > 20 && bpm < 400) st.tempo = bpm;
}

/*
 * The bar Move's clock is in when Bloom first sees it run. It should start at 0, but has been
 * seen starting two bars in; a quarter bar of slack keeps a reading just before a barline on it.
 */
function startBar() {
    const b = clockBeat();
    if (b < 0) return 0;
    return Math.max(0, Math.floor(b / st.beatsPerBar + 0.25)) * st.beatsPerBar;
}

function clockBeat() {
    const c = st.clock;
    if (!c || c.beat < 0) return -1;
    return c.beat + (Date.now() - c.at) / beatMs();
}

/* Count-in is a Move setting; Bloom only needs to know whether it is on. */
function countInOn() {
    const s = readJson('/data/UserData/settings/Settings.json');
    return !!(s && s.isUsingCountIn);
}

/*
 * A run plays steps by position, not by timers: where it is comes from Move's clock when Move
 * plays (so it can't drift from Move), otherwise from the time it started. Each tick works out
 * which step that position falls in and sounds it when it changes.
 *   origin   beat (clock) or Date.now() ms (free) where the run's first step starts
 *   whole    play every saved step, ignoring the Loop range
 *   once     stop after one pass (recording)
 */
function newRun(opts) { return { origin: 0, clock: false, cur: null, offBeat: -1, step: undefined, ...opts }; }

function runOrder(r) { return r.whole ? memOrder() : playOrder(); }

function runPos(r) {
    if (r.clock) { const b = clockBeat(); return b < 0 ? -1 : b - r.origin; }
    return (Date.now() - r.origin) / beatMs();
}

/* Re-anchor a run so it carries on from the same position on a different time base. */
function rebase(r, useClock) {
    const pos = Math.max(0, runPos(r));
    r.clock = useClock;
    r.origin = useClock ? clockBeat() - pos : Date.now() - pos * beatMs();
}

/* Sound whatever the run should be playing now; returns false once a single pass has ended. */
function stepRun(r) {
    const order = runOrder(r);
    if (!order.length) return false;
    const pos = runPos(r);
    if (pos < 0) return true;
    const lens = order.map(s => memBeats(st.mems[s]));
    const total = lens.reduce((x, y) => x + y, 0);
    if (r.once && pos >= total) return false;
    const lap = Math.floor(pos / total);
    let at = pos - lap * total, k = 0;
    while (k < order.length - 1 && at >= lens[k]) at -= lens[k++];
    if (r.offBeat >= 0 && pos >= r.offBeat) { r.offBeat = -1; if (st.rootPad === PLAYER_PAD) stopHeld(); }
    const id = lap * 64 + k;
    if (id === r.cur || st.heldStep >= 0) return true;
    r.cur = id;
    const s = order[k], m = st.mems[s], perf = perfFor(m);
    r.step = s;
    soundChord(PLAYER_PAD, m, memVel(m), perf);
    r.offBeat = perf.gate < 1 ? pos - at + lens[k] * perf.gate : -1;
    return true;
}

/* Jump the run to the previous or next step, keeping time. */
function jumpRun(r, dir) {
    const order = runOrder(r);
    if (!order.length) return;
    const lens = order.map(s => memBeats(st.mems[s]));
    const total = lens.reduce((x, y) => x + y, 0);
    const pos = Math.max(0, runPos(r));
    let at = pos % total, k = 0;
    while (k < order.length - 1 && at >= lens[k]) at -= lens[k++];
    const target = (k + dir + order.length) % order.length;
    const startOf = i => lens.slice(0, i).reduce((x, y) => x + y, 0);
    const shift = startOf(target) - startOf(k);
    r.origin -= r.clock ? shift : shift * beatMs();
    r.cur = null;
}

function startPlayer(opts) {
    if (!memOrder().length) { toast('PROGRESSION', 'SAVE CHORDS TO STEPS'); return false; }
    if (st.rootPad === PLAYER_PAD) stopHeld();
    st.player = newRun(opts);
    return true;
}

function stopPlayer(why) {
    st.player = null;
    if (st.rootPad === PLAYER_PAD) stopHeld();
    if (why) toast('PROGRESSION', why);
}

/*
 * Play: toggle Move's current session transport so you can trial chords over a beat or melody.
 */
function playButton() {
    if (st.movePlaying) {
        pressButton(CC_PLAY);
        if (!st.clock) st.movePlaying = false;
        stopPlayer();
        toast('MOVE', 'STOPPED');
        return;
    }
    if (st.player) stopPlayer();
    pressButton(CC_PLAY);
    if (!st.clock) st.movePlaying = true;
    toast('MOVE', 'PLAYING');
}

/*
 * Move's transport, every tick. A run waiting for Move locks to its clock when it starts
 * (beat 0 is bar 1); a Play-started run stops with Move; a preview carries on by itself.
 */
/*
 * Schwung reads Move's transport only on firmware it knows (2.1.0); elsewhere, Move 2.1.1 among
 * them, "playing" is 255 for unknown. Bloom's clock reads -1 whenever Move is stopped, so the
 * clock decides, except during the count-in after a Record press, when Move plays before its clock runs.
 */
const MOVE_PLAYING = 1, MOVE_STOPPED = 0;

/* Null when there is no telling: Bloom then goes by its own Play presses. */
function transportPlaying(mi) {
    if (mi.playing === MOVE_STOPPED) return false;
    if (!st.clock) return mi.playing === MOVE_PLAYING ? true : null;
    if (clockBeat() >= 0) return true;
    return Date.now() - st.recAt < 2 * st.beatsPerBar * beatMs() + 500;
}

function followTransport() {
    if (typeof host_get_move_info !== 'function') return;
    const mi = host_get_move_info();
    if (!mi || !mi.valid) return;
    const playing = transportPlaying(mi) ?? st.movePlaying;
    if (playing && !st.movePlaying) st.playingSince = Date.now();
    const p = st.player;
    if (p && !st.bounce) {
        if (p.waiting && playing && clockBeat() >= 0) { p.waiting = false; p.clock = true; p.origin = startBar(); p.cur = null; }
        else if (p.waiting && p.startBy && Date.now() > p.startBy) { p.waiting = false; p.origin = Date.now(); }
        else if (!p.waiting && !p.clock && playing && clockBeat() >= 0) rebase(p, true);
        else if (p.clock && clockBeat() < 0) { if (p.linked) stopPlayer(); else rebase(p, false); }
    }
    if (playing === st.movePlaying) return;
    st.movePlaying = playing;
    if (!playing && p && p.linked && !st.bounce) stopPlayer();
    st.dirty = true;
}

function tickPlayer() {
    const p = st.player;
    if (!p || p.waiting) return;
    if (!stepRun(p)) stopPlayer();
}

/* ---------- recording onto Move ---------- */

/*
 * One pass per track: stop Move, select the track, press Record, and play the steps once
 * against Move's clock, then press Play to stop. Chords first, then the bass on its own track.
 *
 * With count-in on, Move reports playing a bar before it records. Whether its clock counts
 * that bar isn't documented, so the first pass measures it: a clock that starts with "playing"
 * includes the count-in (start the chords a bar in), one that starts a bar later doesn't.
 */
/* Input is ignored while recording, so releases of anything held now would never arrive. */
function letGoForRecording() {
    if (st.heldStep >= 0) { st.heldStep = -1; ownVolumeKnob(false); }
    st.del = false; st.undoHeld = false; st.mute = false; st.copy = false; st.sample = false; st.capture = false; st.loop = false;
    st.typesDown = []; st.heldTypes = [];
    if (st.trackHeld >= 0) trackUp(st.trackHeld);
}

function startBounce() {
    const order = playOrder();
    if (!order.length) { toast('RECORD', 'SAVE CHORDS TO STEPS'); return; }
    letGoForRecording();
    st.player = null;
    stopHeld();
    allNotesOff();
    const anyBass = order.some(s => perfFor(st.mems[s]).bass);
    const passes = [{ track: cfg.chordCh, parts: { chords: true, bass: bassOnChords() }, label: 'CHORDS' }];
    if (anyBass && !bassOnChords()) passes.push({ track: cfg.bassCh, parts: { chords: false, bass: true }, label: 'BASS' });
    const now = Date.now();
    st.bounce = { passes, pass: 0, stage: 'stop', pressed: false, at: now, deadline: now + 2500, parts: passes[0].parts, countIn: countInOn() };
    st.dirty = true;
}

/*
 * Record: a live take. Bloom stops Move, selects the chord track and presses Record; whatever is
 * played from then on (pads, steps, Left/Right, the strum plate) lands in a clip there. Record or
 * Play again stops it.
 */
function startLive() {
    letGoForRecording();
    st.player = null;
    stopHeld();
    allNotesOff();
    const now = Date.now();
    st.liveTake = { stage: 'stop', pressed: false, track: cfg.chordCh, at: now, deadline: now + 2500, countIn: countInOn() };
    st.dirty = true;
}

/* Let go of everything first so the note-offs reach the clip, then stop Move. */
function stopLive() {
    const l = st.liveTake;
    stopHeld();
    allNotesOff();
    if (l.stage === 'rec' && l.started) { l.stage = 'ending'; l.at = Date.now() + 200; return; }
    undoArm(l.stage === 'rec' || l.stage === 'running');
    st.liveTake = null;
    requestSelect();
    toast('RECORDING', 'CANCELLED');
}

/* Cancelled before or while recording: stop Move if it runs (or counts in), else take Record off if it was pressed. */
function undoArm(recPressed) {
    if (st.movePlaying || clockBeat() >= 0) pressButton(CC_PLAY);
    else if (recPressed) pressButton(CC_REC);
}

function tickLive() {
    const l = st.liveTake;
    if (!l) return;
    const now = Date.now();
    if (l.stage === 'stop') {
        if (st.movePlaying && now < l.deadline) { if (!l.pressed) { pressButton(CC_PLAY); l.pressed = true; } return; }
        l.stage = 'select'; l.at = now; l.deadline = now + 3000;
    } else if (l.stage === 'select') {
        if (selectStage(l, l.track, now)) l.stage = 'arm';
    } else if (l.stage === 'arm') {
        if (now < l.at) return;
        pressButton(CC_REC);
        l.recAt = st.recAt = now;
        l.stage = 'rec'; l.deadline = now + 8000;
    } else if (l.stage === 'running') {
        const at = recordWhileRunning(l, now);
        if (at === false) { st.liveTake = null; toast('RECORDING', 'MOVE DID NOT START'); }
        else if (at !== null) { l.stage = 'rec'; l.started = true; }
    } else if (l.stage === 'rec') {
        const moving = st.clock ? clockBeat() >= 0 : st.movePlaying;
        if (!l.started && armedOnly(l, now)) { startRunning(l); l.stage = 'running'; }
        else if (moving) l.started = true;
        else if (l.started || now > l.deadline) { st.liveTake = null; requestSelect(); toast('RECORDING', l.started ? 'STOPPED' : 'MOVE DID NOT START'); }
    } else if (l.stage === 'ending' && now >= l.at) {
        if (st.movePlaying) pressButton(CC_PLAY);
        st.liveTake = null;
        requestSelect();
        toast('RECORDED', 'LIVE TAKE T' + (l.track + 1));
    }
    st.dirty = true;
}

function endBounce(title, value) {
    if (st.rootPad === PLAYER_PAD) stopHeld();
    allNotesOff();
    st.bounce = null;
    requestSelect();
    toast(title, value);
}

function cancelBounce() {
    undoArm(['wait', 'running', 'play'].includes(st.bounce.stage));
    endBounce('RECORDING', 'CANCELLED');
}

/* Where a recording pass's first chord goes, once Move's clock has started. */
/*
 * With count-in on, Move's clock either runs through the count-in or starts when recording does.
 * Which one shows in how long the clock took to start after Record was pressed.
 */
/*
 * Move records on its selected track. Its button is pressed every time rather than trusting
 * Schwung's selectedTrack, which has been seen going stale; pressing it again does no harm.
 */
function selectStage(r, track, now) {
    if (!r.selPressed) {
        if (now < r.at || st.controlQueue.length) return false;
        pressButton(CC_TRACK1 - track);
        r.selPressed = true; r.at = now + 400;
        return false;
    }
    if (now < r.at || st.controlQueue.length) return false;
    r.selPressed = false; r.at = now + 100;
    return true;
}

/*
 * On Move 2.1.1 Record pressed while stopped can just arm Move without starting it. When the
 * clock hasn't started well after the count-in would have ended, Bloom disarms, starts Move with
 * Play and presses Record while it runs, which records from Move's next bar.
 */
function armedOnly(r, now) {
    return !!st.clock && clockBeat() < 0 && now - r.recAt > (r.countIn ? st.beatsPerBar * beatMs() : 0) + 1500;
}

function startRunning(r) {
    console.log('pollen: Record only armed Move; starting it with Play and recording from a bar');
    pressButton(CC_REC);
    pressButton(CC_PLAY);
    r.started = Date.now();
}

/* Press Record well inside a bar; returns the bar recording starts on, null to wait, false to give up. */
function recordWhileRunning(r, now) {
    const b = clockBeat(), bar = st.beatsPerBar;
    if (b < 0) return now - r.started > 4000 ? false : null;
    const phase = b % bar;
    if (phase < 0.25 || phase > bar - 1) return null;
    pressButton(CC_REC);
    st.recAt = now;
    return Math.ceil(b / bar) * bar;
}

function bounceOrigin(b) {
    if (!b.countIn) return 0;
    const gap = (b.clockAt - b.recAt) / beatMs();
    const inClock = gap < st.beatsPerBar / 2;
    console.log('pollen: count-in ' + (inClock ? 'is' : 'is not') + ' in Move\'s clock (' + gap.toFixed(2) + ' beats after Record)');
    return inClock ? st.beatsPerBar : 0;
}

function tickBounce() {
    const b = st.bounce;
    if (!b) return;
    const now = Date.now(), pass = b.passes[b.pass];
    if (b.stage === 'stop') {
        if (st.movePlaying && now < b.deadline) { if (!b.pressed) { pressButton(CC_PLAY); b.pressed = true; } return; }
        b.stage = 'select'; b.at = now; b.deadline = now + 3000;
    } else if (b.stage === 'select') {
        if (selectStage(b, pass.track, now)) b.stage = 'arm';
    } else if (b.stage === 'arm') {
        if (now < b.at) return;
        pressButton(CC_REC);
        b.recAt = st.recAt = now;
        b.stage = 'wait'; b.deadline = now + 8000;
    } else if (b.stage === 'wait') {
        b.parts = pass.parts;
        const bar = st.beatsPerBar * beatMs();
        if (st.movePlaying && clockBeat() >= 0) {
            b.clockAt = now;
            b.run = newRun({ clock: true, origin: startBar() + bounceOrigin(b), once: true });
            b.stage = 'play';
        } else if (armedOnly(b, now)) {
            startRunning(b);
            b.stage = 'running';
        } else if (!st.clock && st.movePlaying && now - (st.playingSince || now) > (b.countIn ? bar : 0) + 600) {
            console.log('pollen: no clock from Move, recording on POLLEN\'s own timing');
            b.run = newRun({ origin: (st.playingSince || now) + (b.countIn ? st.beatsPerBar * beatMs() : 0), once: true });
            b.stage = 'play';
        } else if (now > b.deadline) endBounce('RECORD', 'MOVE DID NOT START');
    } else if (b.stage === 'running') {
        const at = recordWhileRunning(b, now);
        if (at === false) endBounce('RECORD', 'MOVE DID NOT START');
        else if (at !== null) { b.run = newRun({ clock: true, origin: at, once: true }); b.stage = 'play'; }
    } else if (b.stage === 'play') {
        if (stepRun(b.run)) { b.step = b.run.step; return; }
        stopHeld(); allNotesOff();
        pressButton(CC_PLAY);
        b.stage = 'after'; b.deadline = now + 3000;
    } else if (b.stage === 'after') {
        if (st.movePlaying && now < b.deadline) return;
        if (b.pass + 1 < b.passes.length) {
            b.pass++; b.stage = 'select'; b.at = now + 400; b.deadline = now + 3000; b.step = undefined; b.run = null;
        } else endBounce('RECORDED', b.passes.map(p => p.label + ' T' + (p.track + 1)).join(' + '));
    }
    st.dirty = true;
}

/* ---------- pads ---------- */

function padDown(i, vel) {
    const row = i >> 3, col = i & 7;
    if (row === 3 && cfg.strike) { strike(i, vel); return; }
    if (i === SUB_PAD) {
        st.subDown = true;
        const canStick = st.rootDown && st.rootPad < 16;
        if (canStick) {
            st.subStick = true;
            st.subOn = !st.subOn;
            if (st.subOn) st.subPick = Math.floor(Math.random() * 1000);
            replayHeld();
        } else {
            st.subStick = false;
            st.subOn = true;
            st.subPick = Math.floor(Math.random() * 1000);
            st.dirty = true;
        }
        return;
    }
    if (i === SLASH_PAD) {
        st.slashDown = true;
        const canStick = st.rootDown && st.rootPad < 16;
        if (canStick) {
            st.slashStick = true;
            if (cfg.slashMode === 0) { // CYCLE: Root -> 3rd -> 5th -> 7th -> Root
                st.slashStep = st.slashStep + 1;
                st.slashOn = true;
            } else if (cfg.slashMode === 7) { // STEP DOWN
                st.slashStep = (st.slashStep % 12) + 1;
                st.slashOn = true;
            } else if (cfg.slashMode === 8) { // RANDOM
                st.slashPick = Math.floor(Math.random() * 1000);
                st.slashOn = true;
            } else {
                st.slashOn = !st.slashOn;
            }
            replayHeld();
        } else {
            st.slashStick = false;
            st.slashOn = true;
            st.slashStep = (cfg.slashMode === 0 || cfg.slashMode === 7) ? 1 : 0;
            st.slashPick = Math.floor(Math.random() * 1000);
            st.dirty = true;
        }
        return;
    }
    if (row === 3 || row === 2) {
        const id = row === 3 ? col : 8 + col;
        st.typesDown = st.typesDown.filter(c => c !== id).concat(id);
        /* Tapped while a chord is held (or ringing in Hold): the modifier stays on it, tap again to take it off. */
        const canStick = st.rootDown && (st.rootPad < 16 || (cfg.strike && st.rootPad >= 24 && st.rootPad < 32));
        if (canStick) {
            if (st.stuckTypes.includes(id)) {
                st.stuckTypes = st.stuckTypes.filter(c => c !== id);
                st.typesDown = st.typesDown.filter(c => c !== id);
            } else st.stuckTypes = withType(st.stuckTypes, id);
        } else st.heldTypes = st.heldTypes.filter(c => c !== id).concat(id);
        replayHeld();
        return;
    }
    if (st.del) { stopHeld(); return; }
    if (cfg.strike) pick(i); else playChordPad(i, vel);
}

function padUp(i) {
    const row = i >> 3, col = i & 7;
    if (row === 3 && cfg.strike) { releaseChord(i); return; }
    if (i === SUB_PAD) {
        st.subDown = false;
        if (!st.subStick) {
            st.subOn = false;
            if (st.rootDown && !st.latched) replayHeld();
        }
        st.dirty = true;
        return;
    }
    if (i === SLASH_PAD) {
        st.slashDown = false;
        if (!st.slashStick) {
            st.slashOn = false;
            st.slashStep = 0;
            if (st.rootDown && !st.latched) replayHeld();
        }
        st.dirty = true;
        return;
    }
    if (row === 3 || row === 2) {
        const id = row === 3 ? col : 8 + col;
        st.typesDown = st.typesDown.filter(c => c !== id);
        if (!st.heldTypes.includes(id)) return;
        st.heldTypes = st.heldTypes.filter(c => c !== id);
        if (st.rootDown && !st.latched) replayHeld();
        st.dirty = true;
        return;
    }
    releaseChord(i);
}

/* ---------- Move's track buttons ---------- */

/*
 * Track buttons work as on Move, which Bloom does for you by pressing Move's own buttons:
 * hold one and turn Volume for that track's volume, Mute + track to mute it, and Delete +
 * track to delete its playing clip (Shift+Undo is Move's Undo). Schwung always hands the
 * Volume knob to Move, so for track volume Bloom only holds Move's track button down and
 * Move does the rest. Move selects a track while its button is down, so Bloom selects the
 * chord track again afterwards.
 */
function trackDb(t) {
    const v = st.tracks[t] && st.tracks[t].volumeDb;
    return typeof v === 'number' && v > -100 ? v.toFixed(1) + ' DB' : '';
}

function trackDown(t) {
    if (st.del) {
        st.controlQueue.push(heldCC(CC_DELETE, 127), [0x0b, 0xb0, CC_TRACK1 - t, 127], [0x0b, 0xb0, CC_TRACK1 - t, 0], heldCC(CC_DELETE, 0));
        requestSelect();
        toast('DELETED T' + (t + 1) + ' CLIP', 'SHIFT+UNDO: BRING BACK');
        return;
    }
    if (st.mute) {
        st.controlQueue.push(heldCC(CC_MUTE, 127), [0x0b, 0xb0, CC_TRACK1 - t, 127], [0x0b, 0xb0, CC_TRACK1 - t, 0], heldCC(CC_MUTE, 0));
        toast('MUTE', 'TRACK ' + (t + 1));
        return;
    }
    st.trackHeld = t;
    injectToMove([0x0b, 0xb0, CC_TRACK1 - t, 127]);
    st.trackPressed = true;
    repaintSoon();
    toast('TRACK ' + (t + 1) + ' VOLUME', trackDb(t) || 'TURN VOLUME KNOB');
}

function trackVolume() {
    const t = st.trackHeld;
    toast('TRACK ' + (t + 1) + ' VOLUME', trackDb(t) || 'CHANGING');
}

/*
 * While a step is held the Volume knob sets that step's volume, so Schwung is asked to keep
 * it from Move (which would change the master volume too). Raised on the step press, before
 * any volume touch, as Schwung requires.
 */
function ownVolumeKnob(on) {
    if (typeof shadow_set_overtake_suppress_master_volume === 'function') shadow_set_overtake_suppress_master_volume(on ? 1 : 0);
}

function trackUp(t) {
    if (st.trackHeld !== t) return;
    if (st.trackPressed) { injectToMove([0x0b, 0xb0, CC_TRACK1 - t, 0]); requestSelect(); repaintSoon(); }
    st.trackHeld = -1;
    st.trackPressed = false;
}

/* ---------- knobs and jog ---------- */

const signed = n => (n > 0 ? '+' : '') + n;

function keyLabel() { return NAMES[st.keyRoot] + ' ' + st.scaleName + (st.keyOwn ? '*' : ''); }

function trackLabel(ch) {
    const t = st.tracks[ch];
    const name = t && t.name ? ' ' + String(t.name).toUpperCase().slice(0, 9) : '';
    return 'TRACK ' + (ch + 1) + name;
}

/* Where the bass is heard live: its own track, or the chord track (by choice, or until its track gets a channel). */
function bassTrackLabel() {
    if (bassOnChords()) return 'CHORD TRACK';
    return 'TRACK ' + (cfg.bassCh + 1) + (bassRoute().needsSetup ? ' (SETUP)' : '');
}

/* Shown when the bass track is on MIDI In Auto: how to give it a channel, on Move's own screen. */
function showBassSetup() {
    const t = cfg.bassCh + 1, c = cfg.chordCh + 1;
    showCard('T' + t + ' NEEDS A CHANNEL', [
        'Live bass: T' + c + ' for now.',
        'Leave POLLEN, hold',
        'Shift + Track ' + t + ',',
        'set MIDI In to ' + t + '.',
        'Record works anyway.'
    ]);
}

function speedLabel(perf) {
    if (perf.mode === M_EUCL_RHYTHM) return RATES[perf.rate][0] + 'C';
    if (usesRate(perf)) return RATES[perf.rate][0];
    return perf.mode === M_STRUM ? perf.strumMs + ' MS' : '-';
}

function voicingLabelOf(perf) { return VOICINGS[perf.spread]; }
function octavesLabel(perf) { return OCTAVES[perf.octaves ?? cfg.octaves]; }

function routeNote(track) {
    const r = route(track);
    return r.off ? 'MIDI IN OFF' : r.auto ? 'AUTO' : 'CH ' + (r.ch + 1);
}

/* A longer message than a toast: a title and up to five lines, for a few seconds. */
function showCard(title, lines) {
    st.toast = { title, lines, until: Date.now() + 4500 };
    st.dirty = true;
    announce(title + '. ' + lines.join(' '));
}

function toast(title, value) {
    st.toast = { title, value, until: Date.now() + TOAST_MS };
    st.dirty = true;
    announce(title + ', ' + value);
}

/* Step through a list of values; the knob needs `need` detents per step so values don't fly past. */
function knobSteps(k, delta, need) {
    st.knobAcc[k] += delta;
    if (Math.abs(st.knobAcc[k]) < need) return 0;
    const dir = Math.sign(st.knobAcc[k]);
    st.knobAcc[k] = 0;
    return dir;
}

function cycle(options, cur, dir) {
    let i = options.indexOf(cur);
    if (i < 0) i = 0;
    return options[clamp(i + dir, 0, options.length - 1)];
}

/*
 * Knobs shape how chords play, the same with or without a step held (holding one points them at
 * that step). With Shift/Copy/Mute/Sample they address secondary layers. Holding Menu shows
 * what the eight knobs do; tapping it opens Settings, for what is set once per Set.
 */
const SHIFT_KNOB_NAMES = ['HARMONY', 'SWING', 'SEED', 'STEP LENGTH', 'GATE', 'STRUM MOVEMENT', 'PROBABILITY', ''];
const COPY_KNOB_NAMES = ['LOOP CHORD', 'SUB MODE', 'SLASH BASS', '', '', '', '', ''];
const MUTE_KNOB_NAMES = ['', '', '', '', '', '', '', ''];
const SAMPLE_KNOB_NAMES = ['STEPS', 'EVENTS', 'ROTATE', 'TIMING', 'DIRECTION', 'NOTE MODE', 'PROBABILITY', 'SWING'];
const CAPTURE_KNOB_NAMES = ['', '', '', '', '', '', '', ''];
const LOOP_KNOB_NAMES = ['', '', '', '', '', '', '', ''];
const SCALE_CHOICES = ['MAJOR', 'MINOR', 'DORIAN', 'MIXOLYDIAN', 'LYDIAN', 'PHRYGIAN', 'LOCRIAN', 'HARMONIC MINOR', 'MELODIC MINOR', 'HARMONIC MAJOR'];
const SHORT_EUCL_NOTE_MODES = [
    'VOICE', 'VOI -1O', 'VOI +1O', 'ROOT', 'LOWEST', 'HIGHEST',
    'ROUND', 'RND -1O', 'RND +1O', 'WIN 2', 'WIN 3', 'PINGPNG',
    'LEAP', 'CALLRSP', 'CHORD', 'SHELL', 'DYAD', 'OCTPAIR',
    'RANDOM', 'WALK', 'DRIFT'
];

const activeStep = () => (st.heldStep >= 0 && st.mems[st.heldStep] ? st.mems[st.heldStep] : null);
const activePerf = (m = activeStep()) => perfFor(m);

function activeLayer() {
    if (st.shift) return 'shift';
    if (st.copy) return 'copy';
    if (st.mute) return 'mute';
    if (st.sample) return 'sample';
    if (st.capture) return 'capture';
    if (st.loop) return 'loop';
    return 'none';
}

const LAYER_KNOB_NAMES = {
    none: KNOB_NAMES,
    shift: SHIFT_KNOB_NAMES,
    copy: COPY_KNOB_NAMES,
    mute: MUTE_KNOB_NAMES,
    sample: SAMPLE_KNOB_NAMES,
    capture: CAPTURE_KNOB_NAMES,
    loop: LOOP_KNOB_NAMES
};

function euclUnmappedGlobal(k, m = activeStep()) {
    const layer = activeLayer();
    if (!isEuclidMode(perfFor(m))) return false;
    if (layer === 'none' && k === 2) return true;
    if (layer === 'shift' && (k === 1 || k === 5 || k === 6)) return true;
    return false;
}

const freeKnob = (k, m = activeStep()) => !LAYER_KNOB_NAMES[activeLayer()][k] || euclUnmappedGlobal(k, m);
const gateLabel = g => Math.round(g * 100) + '%';
const swingLabel = (sw = activePerf().swing) => (sw ? SWINGS[sw] + '%' : 'OFF');
const chordRowsLabel = () => NAMES[pcOf(padInfo(0, 0).pc)] + (st.turn ? '' : ' (KEY)');

function knobTitle(k) {
    const base = LAYER_KNOB_NAMES[activeLayer()][k];
    if (activeLayer() === 'sample') return 'L' + (st.euclLane + 1) + ' ' + base;
    return base;
}

function knobValue(k, m = activeStep()) {
    const layer = activeLayer();
    if (layer === 'shift') return shiftValue(k, m);
    if (layer === 'copy') return copyValue(k, m);
    if (layer === 'sample') return sampleValue(k, m);
    if (layer === 'mute' || layer === 'capture' || layer === 'loop') return '';
    const g = perfFor(m);
    switch (k) {
        case 0: return MODES[g.mode];
        case 1: return usesRate(g) ? (g.mode === M_EUCL_RHYTHM ? RATES[g.rate][0] + ' CYC @ ' + Math.round(st.tempo) : RATES[g.rate][0] + ' @ ' + Math.round(st.tempo)) : g.strumMs + ' MS';
        case 2: return STRUM_DIRS[g.strumDir];
        case 3: return octavesLabel(g);
        case 4: return voicingLabelOf(g);
        case 5: return STRUM_CURVES[g.strumCurve];
        case 6: return STRUM_RAMPS[g.strumRamp];
        case 7: return g.feel ? 'LOOSE ' + g.feel : 'STEADY';
    }
    return '';
}

function shiftValue(k, m = activeStep()) {
    const g = perfFor(m);
    switch (k) {
        case 0: return HARMONIES[g.harmony];
        case 1: return swingLabel(g.swing);
        case 2: return '#' + g.strumSeed;
        case 3: return beatsLabel(memBeats(m));
        case 4: return gateLabel(g.gate);
        case 5: return STRUM_MOVES[g.strumMove];
        case 6: return g.prob + '%';
    }
    return '';
}

function sampleValue(k, m = activeStep()) {
    const lane = perfFor(m).eucl[st.euclLane] || DEFAULT_EUCL_LANES[st.euclLane];
    switch (k) {
        case 0: return lane.steps + ' ST';
        case 1: return lane.events === 0 ? 'OFF' : lane.events + '/' + lane.steps;
        case 2: return 'ROT ' + lane.rot;
        case 3: return EUCL_TIMINGS[lane.timing][0];
        case 4: return STRUM_DIRS[lane.dir ?? 0];
        case 5: return EUCL_NOTE_MODES[lane.noteMode ?? 0];
        case 6: return (lane.prob ?? 100) + '%';
        case 7: return swingLabel(lane.swing ?? 0);
    }
    return '';
}

function copyValue(k, m = activeStep()) {
    const g = perfFor(m);
    switch (k) {
        case 0: return g.loopChord ? 'ON' : 'OFF';
        case 1: return SUB_MODES[g.subMode];
        case 2: return SLASH_MODES[g.slashMode];
    }
    return '';
}

/* The Menu / held-step / Sample map: the eight knobs of the active layer, short enough for two columns. */
function knobMap(m = activeStep()) {
    const layer = activeLayer();
    const g = perfFor(m);
    const eucl = isEuclidMode(g);
    if (layer === 'shift') {
        return [
            [('HRM ' + HARMONIES[g.harmony]).slice(0, 10), g.harmony !== 0],
            eucl ? ['---', false] : ['SWING ' + swingLabel(g.swing), g.swing !== 0],
            ['SEED #' + g.strumSeed, g.strumSeed !== 1],
            [beatsLabel(memBeats(m)), !!(m && m.beats != null)],
            ['GATE ' + gateLabel(g.gate), g.gate !== 1],
            eucl ? ['---', false] : [('MOV ' + STRUM_MOVES[g.strumMove]).slice(0, 10), g.strumMove !== 0],
            eucl ? ['---', false] : ['PROB ' + g.prob + '%', g.prob !== 100],
            ['---', false]
        ];
    }
    if (layer === 'copy') {
        return [
            ['LOOP ' + (g.loopChord ? 'ON' : 'OFF'), !!g.loopChord],
            [('SUB ' + SUB_MODES[g.subMode]).slice(0, 10), g.subMode !== 0],
            [('SLS ' + SLASH_MODES[g.slashMode]).slice(0, 10), g.slashMode !== 0],
            ['---', false], ['---', false], ['---', false], ['---', false], ['---', false]
        ];
    }
    if (layer === 'sample') {
        const l = g.eucl[st.euclLane] || DEFAULT_EUCL_LANES[st.euclLane];
        const def = DEFAULT_EUCL_LANES[st.euclLane];
        return [
            ['STP ' + l.steps, l.steps !== def.steps],
            [l.events === 0 ? 'EV OFF' : 'EV ' + l.events + '/' + l.steps, l.events !== def.events],
            ['ROT ' + l.rot, l.rot !== def.rot],
            ['TM ' + EUCL_TIMINGS[l.timing][0], l.timing !== def.timing],
            [('DIR ' + STRUM_DIRS[l.dir ?? 0]).slice(0, 10), (l.dir ?? 0) !== 0],
            [(SHORT_EUCL_NOTE_MODES[l.noteMode ?? 0] || 'VOICE').slice(0, 10), (l.noteMode ?? 0) !== 0],
            ['PRB ' + (l.prob ?? 100) + '%', (l.prob ?? 100) !== 100],
            ['SWG ' + swingLabel(l.swing ?? 0), (l.swing ?? 0) !== 0]
        ];
    }
    if (layer === 'mute' || layer === 'capture' || layer === 'loop') {
        return Array.from({ length: 8 }, () => ['---', false]);
    }
    return [
        [SHORT_MODES[g.mode], false], ['SPD ' + speedLabel(g), false],
        eucl ? ['---', false] : [('DIR ' + STRUM_DIRS[g.strumDir]).slice(0, 10), g.strumDir !== 0], [octavesLabel(g), g.octaves !== 0],
        [voicingLabelOf(g).slice(0, 10), g.spread !== 0], [('CRV ' + STRUM_CURVES[g.strumCurve]).slice(0, 10), g.strumCurve !== 0],
        [('RMP ' + STRUM_RAMPS[g.strumRamp]).slice(0, 10), g.strumRamp !== 0], ['FEEL ' + g.feel, g.feel !== 0]
    ];
}

function knob(k, delta) {
    if (st.menu) st.menu.used = true;
    if (freeKnob(k)) return;
    if (st.heldStep >= 0 && st.mems[st.heldStep]) { stepKnob(st.heldStep, k, delta); return; }
    const layer = activeLayer();
    if (layer === 'shift') shiftKnob(k, delta);
    else if (layer === 'copy') copyKnob(k, delta);
    else if (layer === 'sample') sampleKnob(k, delta);
    else playKnob(k, delta);
}

/* Bloom's own key: a root and scale that hold until the Set's key changes on Move. */
function setKey(root, scaleName) {
    st.keyRoot = root;
    st.scaleName = scaleName;
    st.scale = scaleFor(scaleName) || MAJOR;
    st.turn = 0;
    st.keyOwn = root !== st.moveRoot || scaleName !== st.moveScaleName;
    st.dirty = true;
}

function shiftKnob(k, delta) {
    if (k === 2) {
        cfg.strumSeed = clamp(cfg.strumSeed + delta, 1, 99);
        if (st.arp) refreshArp();
        cfg.dirtyAt = Date.now();
        toast(knobTitle(k), knobValue(k));
        return;
    }
    if (k === 6) {
        const dir = knobSteps(8 + k, delta, 2);
        if (!dir) { toast(knobTitle(k), knobValue(k)); return; }
        cfg.prob = clamp(cfg.prob + dir * 5, 0, 100);
        if (st.arp) refreshArp();
        cfg.dirtyAt = Date.now();
        toast(knobTitle(k), knobValue(k));
        return;
    }
    const dir = knobSteps(8 + k, delta, 4);
    if (!dir) { toast(knobTitle(k), knobValue(k)); return; }
    if (k === 0) { cfg.harmony = clamp(cfg.harmony + dir, 0, HARMONIES.length - 1); replayHeld(); }
    else if (k === 1) cfg.swing = clamp(cfg.swing + dir, 0, SWINGS.length - 1);
    else if (k === 3) {
        cfg.beats = cycle(STEP_BEATS, memBeats(null), dir);
        if (st.arp && st.arp.kind === 'euclid') st.arp.resetAt = Date.now() + cfg.beats * beatMs();
    }
    else if (k === 4) { cfg.gate = cycle(GATES, cfg.gate, dir); if (st.arp) refreshArp(); }
    else if (k === 5) { cfg.strumMove = clamp(cfg.strumMove + dir, 0, STRUM_MOVES.length - 1); if (st.arp) refreshArp(); }
    cfg.dirtyAt = Date.now();
    toast(knobTitle(k), knobValue(k));
}

function applyEuclKnob(l, k, dir) {
    if (k === 0) {
        l.steps = clamp(l.steps + dir, 1, 16);
        if (l.events > l.steps) l.events = l.steps;
        if (l.rot >= l.steps) l.rot = l.steps - 1;
    } else if (k === 1) {
        l.events = clamp(l.events + dir, 0, l.steps);
    } else if (k === 2) {
        l.rot = ((l.rot + dir) % l.steps + l.steps) % l.steps;
    } else if (k === 3) {
        l.timing = clamp(l.timing + dir, 0, EUCL_TIMINGS.length - 1);
    } else if (k === 4) {
        l.dir = clamp((l.dir ?? 0) + dir, 0, STRUM_DIRS.length - 1);
    } else if (k === 5) {
        l.noteMode = clamp((l.noteMode ?? 0) + dir, 0, EUCL_NOTE_MODES.length - 1);
    } else if (k === 6) {
        l.prob = clamp((l.prob ?? 100) + dir * 5, 0, 100);
    } else if (k === 7) {
        l.swing = clamp((l.swing ?? 0) + dir, 0, SWINGS.length - 1);
    }
}

function sampleKnob(k, delta) {
    const dir = knobSteps(32 + k, delta, 2);
    if (!dir) { toast(knobTitle(k), knobValue(k)); return; }
    const l = cfg.eucl[st.euclLane];
    applyEuclKnob(l, k, dir);
    if (st.arp && st.arp.kind === 'euclid') refreshArp();
    cfg.dirtyAt = Date.now();
    toast(knobTitle(k), knobValue(k));
}

function copyKnob(k, delta) {
    const dir = knobSteps(16 + k, delta, k === 1 ? 3 : 4);
    if (!dir) { toast(knobTitle(k), knobValue(k)); return; }
    if (k === 0) {
        cfg.loopChord = !cfg.loopChord;
        if (!cfg.loopChord) st.chordLoop = null;
    } else if (k === 1) {
        cfg.subMode = clamp(cfg.subMode + dir, 0, SUB_MODES.length - 1);
        if (st.subOn && st.rootDown) replayHeld();
    } else if (k === 2) {
        cfg.slashMode = clamp(cfg.slashMode + dir, 0, SLASH_MODES.length - 1);
        st.slashStep = 0;
        if (st.slashOn && st.rootDown) replayHeld();
    }
    cfg.dirtyAt = Date.now();
    toast(knobTitle(k), knobValue(k));
}

function toggleSmooth() {
    cfg.smooth = !cfg.smooth;
    cfg.dirtyAt = Date.now();
    st.prev = null;
    toast('VOICE LEADING', cfg.smooth ? 'SMOOTH' : 'OFF');
}

function toggleKeyLock() {
    cfg.keyLock = !cfg.keyLock;
    cfg.dirtyAt = Date.now();
    toast('OUT-OF-KEY CHORDS', cfg.keyLock ? 'HIDDEN' : 'PLAYABLE');
}

function togglePlayStyle() {
    if (st.rootDown || st.latched) stopHeld();
    cfg.strike = !cfg.strike;
    cfg.dirtyAt = Date.now();
    st.sel = null;
    st.armNotes = [];
    st.heldTypes = [];
    st.stuckTypes = [];
    st.typesDown = [];
}

/* ---------- Settings: what is set once per Set, in a list Menu opens ---------- */

const SETTINGS = [
    'KEY', 'SCALE',
    'CHORDS ON', 'BASS ON', 'MIDI OUT', 'PAD COLOURS', 'PLAY STYLE',
    'VOLUME', 'SOUND', 'CHORD ROWS',
    'VEL -> SPEED', 'LOOP CHORD',
    'SUB MODE', 'SLASH BASS'
];

function settingValue(i) {
    switch (i) {
        case 0: return NAMES[st.keyRoot] + (st.keyOwn ? ' (POLLEN)' : ' (SET)');
        case 1: return st.scaleName + (st.keyOwn ? ' (POLLEN)' : ' (SET)');
        case 2: return 'T' + (cfg.chordCh + 1);
        case 3: return !cfg.bass ? 'OFF' : (bassOnChords() ? 'CHORD TRACK' : 'T' + (cfg.bassCh + 1));
        case 4: return OUTS[cfg.out];
        case 5: return THEMES[cfg.theme].name;
        case 6: return cfg.strike ? 'PICK' : 'TOUCH';
        case 7: return cfg.vol + '%';
        case 8: return SOUNDS[cfg.sound];
        case 9: return chordRowsLabel();
        case 10: return VEL_STRUMS[cfg.velStrum];
        case 11: return cfg.loopChord ? 'ON' : 'OFF';
        case 12: return SUB_MODES[cfg.subMode];
        case 13: return SLASH_MODES[cfg.slashMode];
    }
    return '';
}

function toggleSettings() {
    st.settings = st.settings ? null : { i: 0, edit: false };
    st.dirty = true;
}

/* The wheel moves through the list; a click picks a setting, and then the wheel changes it. */
function settingsWheel(dir) {
    const s = st.settings;
    if (s.edit) changeSetting(s.i, dir);
    else s.i = clamp(s.i + dir, 0, SETTINGS.length - 1);
    st.dirty = true;
}

function changeSetting(i, dir) {
    if (i === 0) { setKey(pcOf(st.keyRoot + dir), st.scaleName); cfg.dirtyAt = Date.now(); st.dirty = true; return; }
    if (i === 1) {
        const list = SCALE_CHOICES.includes(st.scaleName) ? SCALE_CHOICES : [st.scaleName, ...SCALE_CHOICES];
        setKey(st.keyRoot, cycle(list, st.scaleName, dir));
        cfg.dirtyAt = Date.now(); st.dirty = true; return;
    }
    if (i === 6) { if (cfg.strike !== dir > 0) togglePlayStyle(); return; }
    if (i === 5) { cfg.theme = clamp(cfg.theme + dir, 0, THEMES.length - 1); applyTheme(); }
    if (i === 4) {
        const was = cfg.out;
        allNotesOff();
        cfg.out = clamp(cfg.out + dir, 0, OUTS.length - 1);
        if (cfg.out !== was && cfg.out !== OUT_MOVE) showCard('MIDI OUT: ' + OUTS[cfg.out], ['Gear on the USB-A port:', 'chords on channel 1,', 'bass on channel 2.', 'Record still goes', 'to Move tracks.']);
    }
    if (i === 2) { allNotesOff(); cfg.chordCh = (cfg.chordCh + dir + 4) % 4; requestSelect(); }
    if (i === 3) {
        allNotesOff();
        const opts = ['off', ...[-1, 0, 1, 2, 3].filter(t => t !== cfg.chordCh)];
        const cur = !cfg.bass ? 'off' : (bassOnChords() ? -1 : cfg.bassCh);
        const next = cycle(opts, cur, dir);
        if (next === 'off') {
            cfg.bass = false;
        } else {
            cfg.bass = true;
            cfg.bassCh = next;
            if (bassRoute().needsSetup) showBassSetup();
        }
    }
    if (i === 7) cfg.vol = clamp(cfg.vol + dir * 5, 0, 100);
    if (i === 8) {
        cfg.sound = clamp(cfg.sound + dir, 0, SOUNDS.length - 1);
        if (cfg.sound !== S_HOLD && st.latched) stopHeld();
        else if (cfg.sound === S_MUTED) st.chordLoop = null;
        else if (st.rootDown) replayHeld();
    }
    if (i === 9) st.turn = clamp(st.turn + dir, -6, 6);
    if (i === 10) cfg.velStrum = clamp(cfg.velStrum + dir, 0, VEL_STRUMS.length - 1);
    if (i === 11) {
        cfg.loopChord = !cfg.loopChord;
        if (!cfg.loopChord) st.chordLoop = null;
    }
    if (i === 12) {
        cfg.subMode = clamp(cfg.subMode + dir, 0, SUB_MODES.length - 1);
        if (st.subOn && st.rootDown) replayHeld();
    }
    if (i === 13) {
        cfg.slashMode = clamp(cfg.slashMode + dir, 0, SLASH_MODES.length - 1);
        st.slashStep = 0;
        if (st.slashOn && st.rootDown) replayHeld();
    }
    cfg.dirtyAt = Date.now();
    st.dirty = true;
}

/* A running arp/euclid follows the global knobs on pads, or the held step's snapshot on a held step. */
function refreshArp(overridePerf = null) {
    const a = st.arp;
    if (!a) return;
    if (!overridePerf && a.pad >= 32) return;
    const p = overridePerf || {
        ...a.perf, rate: cfg.rate, spread: cfg.spread, octaves: cfg.octaves, harmony: cfg.harmony,
        strumMs: cfg.strumMs, gate: cfg.gate, feel: cfg.feel, prob: cfg.prob,
        swing: cfg.swing, beats: cfg.beats, loopChord: cfg.loopChord,
        strumDir: cfg.strumDir, strumMove: cfg.strumMove, strumCurve: cfg.strumCurve, strumRamp: cfg.strumRamp, strumSeed: cfg.strumSeed
    };
    a.perf = { ...a.perf, ...p };
    if (a.perf.mode === M_PULSE) return;
    const resolved = resolveArpParams(a.base, a.perf, a.altDown, a.voicingCtx);
    a.notes = resolved.notes;
    a.spreadIdx = resolved.spreadIdx;
    a.octIdx = resolved.octIdx;
    a.dirIdx = resolved.dirIdx;
    a.curveIdx = resolved.curveIdx;
    a.rampIdx = resolved.rampIdx;
    if (a.kind === 'euclid') {
        const bc = euclidBaseChord(a.base, a.perf, a.voicingCtx);
        const seedVal = a.perf.strumSeed ?? cfg.strumSeed;
        a.stacked = bc.stacked;
        a.sortedAsc = bc.sortedAsc;
        a.rootNote = bc.rootNote;
        a.notes = bc.sortedAsc;
        a.spreadIdx = bc.spreadIdx;
        a.octIdx = bc.octIdx;
        a.curveIdx = a.perf.strumCurve ?? cfg.strumCurve;
        a.rampIdx = a.perf.strumRamp ?? cfg.strumRamp;
        a.euclCfg = cloneEucl(overridePerf ? overridePerf.eucl : cfg.eucl);
        a.resetBeats = overridePerf ? (overridePerf.beats || 0) : cfg.beats;
        const now = Date.now();
        a.lanes = a.euclCfg.map((lc, li) => buildEuclidLaneState(lc, bc.stacked, seedVal, li, now, a.lanes[li]));
    }
}

function playKnob(k, delta) {
    if (k === 1 && !usesRate()) {
        cfg.strumMs = clamp(cfg.strumMs + delta * (cfg.strumMs >= 150 ? 5 : 2), 5, 500);
    } else {
        const dir = knobSteps(k, delta, 4);
        if (!dir) { toast(KNOB_NAMES[k], knobValue(k)); return; }
        if (k === 0) {
            const changed = setPlayMode(cfg.mode + dir);
            if (changed && (st.rootDown || st.latched)) { const l = st.latched; allNotesOff(); replayHeld(); st.latched = l; }
        }
        else if (k === 1) { cfg.rate = clamp(cfg.rate + dir, 0, RATES.length - 1); refreshArp(); }
        else if (k === 2) { cfg.strumDir = clamp(cfg.strumDir + dir, 0, STRUM_DIRS.length - 1); if (st.arp) refreshArp(); }
        else if (k === 3) {
            cfg.octaves = clamp(cfg.octaves + dir, 0, OCTAVES.length - 1);
            if (st.arp) refreshArp();
            else replayHeld();
        }
        else if (k === 4) {
            cfg.spread = clamp(cfg.spread + dir, 0, VOICINGS.length - 1);
            if (st.arp) refreshArp();
            else replayHeld();
        }
        else if (k === 5) { cfg.strumCurve = clamp(cfg.strumCurve + dir, 0, STRUM_CURVES.length - 1); if (st.arp) refreshArp(); }
        else if (k === 6) { cfg.strumRamp = clamp(cfg.strumRamp + dir, 0, STRUM_RAMPS.length - 1); if (st.arp) refreshArp(); }
        else if (k === 7) { cfg.feel = clamp(cfg.feel + dir, 0, 10); if (st.arp) refreshArp(); }
    }
    cfg.dirtyAt = Date.now();
    toast(KNOB_NAMES[k], knobValue(k));
}

/*
 * Knobs while holding a step set how that step plays. The first value of each is DEFAULT
 * (null), which follows the global knob.
 */
const STRUM_MS = [null]; for (let ms = 5; ms <= 150; ms += 5) STRUM_MS.push(ms); for (let ms = 175; ms <= 500; ms += 25) STRUM_MS.push(ms);
const STEP_VOLS = []; for (let v = 5; v <= 100; v += 5) STEP_VOLS.push(v);

const STEP_SEEDS = [null]; for (let sd = 1; sd <= 99; sd++) STEP_SEEDS.push(sd);

function stepVol(s, delta) {
    const m = st.mems[s];
    const dir = knobSteps(4, delta, 1);
    if (!dir) return;
    const next = { ...m, vol: cycle(STEP_VOLS, m.vol ?? 100, dir) };
    if (next.vol === 100) delete next.vol;
    editMems(() => { st.mems[s] = next; });
    soundChord(32 + s, next, memVel(next), perfFor(next));
}

function applyStepUpdate(s, next, replay = false) {
    editMems(() => { st.mems[s] = next; });
    const p = perfFor(next);
    if (!replay && st.arp && st.arp.pad === 32 + s) {
        refreshArp(p);
        if (st.arp.kind === 'euclid' && st.arp.resetBeats > 0 && !st.arp.resetAt) {
            st.arp.resetAt = Date.now() + st.arp.resetBeats * beatMs();
        }
        return;
    }
    if (!replay && st.chordLoop && st.chordLoop.pad === 32 + s) {
        st.chordLoop.perf = p;
        return;
    }
    soundChord(32 + s, next, memVel(next), p);
}

/* Holding a step points all 5 knob layers (unshifted, Shift, Copy, Mute, Sample) at that step's snapshot. */
function stepKnob(s, k, delta) {
    const m = st.mems[s];
    if (!m) return;
    const p = perfFor(m);
    const next = { ...m };
    let replay = false;

    if (st.shift) {
        if (k === 2) {
            next.strumSeed = clamp(p.strumSeed + delta, 1, 99);
        } else if (k === 6) {
            const dir = knobSteps(8 + k, delta, 2);
            if (!dir) { toast(knobTitle(k), knobValue(k, m)); return; }
            next.prob = clamp(p.prob + dir * 5, 0, 100);
        } else {
            const dir = knobSteps(8 + k, delta, 4);
            if (!dir) { toast(knobTitle(k), knobValue(k, m)); return; }
            if (k === 0) { next.harmony = clamp(p.harmony + dir, 0, HARMONIES.length - 1); replay = true; }
            else if (k === 1) next.swing = clamp(p.swing + dir, 0, SWINGS.length - 1);
            else if (k === 3) {
                next.beats = cycle(STEP_BEATS, memBeats(m), dir);
                if (st.arp && st.arp.pad === 32 + s && st.arp.kind === 'euclid') {
                    st.arp.resetAt = Date.now() + next.beats * beatMs();
                }
            }
            else if (k === 4) next.gate = cycle(GATES, p.gate, dir);
            else if (k === 5) next.strumMove = clamp(p.strumMove + dir, 0, STRUM_MOVES.length - 1);
        }
    } else if (st.copy) {
        const dir = knobSteps(16 + k, delta, k === 1 ? 3 : 4);
        if (!dir) { toast(knobTitle(k), knobValue(k, m)); return; }
        if (k === 0) { next.loopChord = !p.loopChord; replay = true; }
        else if (k === 1) { next.subMode = clamp(p.subMode + dir, 0, SUB_MODES.length - 1); replay = true; }
        else if (k === 2) { next.slashMode = clamp(p.slashMode + dir, 0, SLASH_MODES.length - 1); replay = true; }
    } else if (st.sample) {
        const dir = knobSteps(32 + k, delta, 2);
        if (!dir) { toast(knobTitle(k), knobValue(k, m)); return; }
        next.eucl = normalizeEucl(p.eucl);
        applyEuclKnob(next.eucl[st.euclLane], k, dir);
    } else {
        if (k === 1 && !usesRate(p)) {
            next.strumMs = clamp(p.strumMs + delta * (p.strumMs >= 150 ? 5 : 2), 5, 500);
        } else {
            const dir = knobSteps(k, delta, 4);
            if (!dir) { toast(knobTitle(k), knobValue(k, m)); return; }
            if (k === 0) {
                next.mode = clamp(p.mode + dir, 0, MODES.length - 1);
                replay = true;
            }
            else if (k === 1) next.rate = clamp(p.rate + dir, 0, RATES.length - 1);
            else if (k === 2) next.strumDir = clamp(p.strumDir + dir, 0, STRUM_DIRS.length - 1);
            else if (k === 3) { next.octaves = clamp(p.octaves + dir, 0, OCTAVES.length - 1); replay = !(st.arp && st.arp.pad === 32 + s); }
            else if (k === 4) { next.spread = clamp(p.spread + dir, 0, VOICINGS.length - 1); replay = !(st.arp && st.arp.pad === 32 + s); }
            else if (k === 5) next.strumCurve = clamp(p.strumCurve + dir, 0, STRUM_CURVES.length - 1);
            else if (k === 6) next.strumRamp = clamp(p.strumRamp + dir, 0, STRUM_RAMPS.length - 1);
            else if (k === 7) next.feel = clamp(p.feel + dir, 0, 10);
        }
    }

    if (next.vol === 100) delete next.vol;
    applyStepUpdate(s, next, replay);
    toast(knobTitle(k), knobValue(k, next));
}

function wheel(dir) {
    if (st.heldStep >= 0) { turnStep(st.heldStep, dir); return; }
    if (st.rootDown && (st.rootPad < 16 || (cfg.strike && st.rootPad >= 24 && st.rootPad < 32))) {
        st.voicing = clamp(st.voicing + dir, -4, 6);
        replayHeld();
        return;
    }
    st.voicing = clamp(st.voicing + dir, -4, 6);
    toast('INVERSION', signed(st.voicing));
}


/* ---------- Move's set ---------- */

function readMoveInfo() {
    if (typeof host_get_move_info !== 'function') return;
    const mi = host_get_move_info();
    /* While Schwung is not reading Move, the last selection Bloom saw may no longer be true. */
    st.moveUnread = !!mi && !mi.valid;
    if (!mi || !mi.valid) { st.selTrack = -1; st.tracks = st.tracks.map(t => t && { ...t, selected: 255 }); return; }
    const root = mi.rootNote >= 0 && mi.rootNote < 12 ? mi.rootNote : 0;
    const scale = scaleFor(mi.scale) || MAJOR;
    const scaleName = scaleFor(mi.scale) ? String(mi.scale).toUpperCase() : 'MAJOR';
    /* A key picked in Bloom holds until the Set's key changes on Move; then the Set's is back. */
    if (root !== st.moveRoot || scaleName !== st.moveScaleName) {
        st.moveRoot = root; st.moveScaleName = scaleName; st.keyOwn = false;
    }
    if (!st.keyOwn && (root !== st.keyRoot || scaleName !== st.scaleName)) {
        st.keyRoot = root; st.scale = scale; st.scaleName = scaleName; st.turn = 0;
        st.dirty = true;
    }
    if (mi.tempo > 0) st.tempo = mi.tempo;
    if (mi.tsUpper > 0 && mi.tsUpper < 32) st.beatsPerBar = mi.tsUpper;
    if (Array.isArray(mi.tracks)) st.tracks = mi.tracks;
    st.selTrack = mi.selectedTrack >= 0 && mi.selectedTrack < 4 ? mi.selectedTrack : -1;
}

/* ---------- LEDs ---------- */

function playingStep() {
    if (st.bounce) return st.bounce.step;
    if (st.player && st.rootPad === PLAYER_PAD && st.rootDown) return st.player.step;
    if (st.rootDown && st.rootPad >= 32 && st.rootPad < 48) return st.rootPad - 32;
    return -1;
}

function padColor(i) {
    const row = i >> 3, col = i & 7;
    if (row === 3) return cfg.strike ? strikeColor(i) : typeColor(col);
    if (row === 2) return modColor(col);
    if (i === SUB_PAD) return st.subOn || st.subDown ? 18 : 100;      // pink (bright when active)
    if (i === SLASH_PAD) return st.slashOn || st.slashDown ? 19 : 101; // purple (bright when active)
    if (st.rootDown && i === st.rootPad) return COL.held;
    if (cfg.strike && st.sel && i === st.sel.pad) return COL.held;
    const p = padInfo(row, col);
    if (st.rootDown && st.rootPad >= 32 && st.cur && pcOf(st.cur.pc) === pcOf(p.pc) && (st.cur.q === 'maj') === (row === 0)) return COL.held;
    if (!p.inKey) return cfg.keyLock ? COL.off : (row ? COL.minOut : COL.majOut);
    return row ? COL.min : COL.maj;
}

/* Top row, pick-then-strike: plain is white, voicings that stay in key violet, ones that leave it red. */
function strikeColor(i) {
    if (st.rootDown && i === st.rootPad) return COL.held;
    if (!st.sel) return COL.vdviolet;
    const base = strikeBase(), shape = strikeShape(i & 7, base);
    if (!chordInKey(base.pc, shape.q, shape.ext)) return COL.clash;
    return (i & 7) === 0 ? COL.white : COL.violet;
}

/* Modifier pads (Row 4 ids 0..7, Row 3 ids 8..15): brighter while held/stuck; red when leaving the key. */
function modPadColor(id) {
    const [kind, val] = ALL_MODS[id];
    const held = activeTypes().includes(id);
    const ref = st.rootDown && st.rootPad < 16
        ? padInfo(st.rootPad >> 3, st.rootPad & 7)
        : (cfg.strike && st.sel ? st.sel : (st.rootDown ? st.cur : null));
    if (!ref || !ref.q || !QUAL[ref.q]) {
        if (kind === 'tr') return held ? COL.white : (val > 0 ? 4 : 5); // +1 yellow/amber, -1 orange
        return held ? COL.violet : COL.vdviolet;
    }
    const clash = kind === 'tr'
        ? !chordInKey(ref.pc + val, ref.q, [])
        : kind === 'q'
            ? !chordInKey(ref.pc, val, [])
            : !chordInKey(ref.pc, ref.q, [val]);
    if (held) return clash ? COL.clash : COL.violet;
    return clash ? COL.dclash : COL.dviolet;
}

function typeColor(col) { return modPadColor(col); }
function modColor(col) { return modPadColor(8 + col); }

const blinkOn = () => Math.floor(Date.now() / 220) % 2 === 0;

function stepColor(s) {
    if (st.sample) {
        if (s % 2 === 1) return COL.off;
        const laneIdx = s >> 1;
        const lane = activePerf().eucl[laneIdx];
        const base = lane && lane.events > 0 ? LAYER_COL.shift : COL.white;
        if (laneIdx === st.euclLane) return blinkOn() ? base : COL.off;
        return base;
    }
    if (playingStep() === s) return COL.memOn;
    if (st.mems[s]) return COL.mem;
    return st.shift ? COL.memSlot : COL.off;
}

function activeKnobColor() {
    if (st.del) return LAYER_COL.del;
    if (st.undoHeld) return LAYER_COL.undo;
    return LAYER_COL[activeLayer()];
}

function toggleLayer(name) {
    const on = !st[name];
    st.shift = false; st.copy = false; st.mute = false; st.sample = false; st.capture = false; st.loop = false;
    st[name] = on;
    if (name === 'sample' && on) st.toast = null;
    st.dirty = true;
}

function buttonLed(cc, color) {
    if (st.btnLeds[cc] === color) return false;
    setButtonLED(cc, color);
    st.btnLeds[cc] = color;
    return true;
}

/* The MIDI buffer holds ~64 packets, so send a few LED changes per tick. */
function updateLeds() {
    let sent = 0;
    for (let i = 0; i < 48 && sent < LEDS_PER_TICK; i++) {
        const c = i < 32 ? padColor(i) : stepColor(i - 32);
        if (ledShown[i] === c) continue;
        setLED(i < 32 ? PAD0 + i : STEP0 + i - 32, c);
        ledShown[i] = c;
        sent++;
    }
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_PLAY, st.movePlaying ? COL.held : COL.off);
    for (let t = 0; t < 4 && sent < LEDS_PER_TICK; t++)
        sent += buttonLed(CC_TRACK1 - t, t === st.trackHeld ? COL.white : t === cfg.chordCh ? COL.maj : cfg.bass && !bassOnChords() && t === cfg.bassCh ? COL.min : COL.off);
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_MENU, st.settings || (st.menu && st.menu.shown) ? COL.white : COL.off);
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_SHIFT, st.shift ? LAYER_COL.shift : COL.white);
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_COPY, st.copy ? LAYER_COL.copy : COL.white);
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_MUTE, st.mute ? LAYER_COL.mute : COL.white);
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_SAMPLE, st.sample ? LAYER_COL.sample : COL.white);
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_CAPTURE, st.capture ? LAYER_COL.capture : COL.white);
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_LOOP, st.loop ? LAYER_COL.loop : COL.white);
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_DELETE, st.del ? LAYER_COL.del : COL.white);
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_UNDO, st.undoHeld ? LAYER_COL.undo : COL.white);
    const knobColor = activeKnobColor();
    const ignoreFree = st.del || st.undoHeld;
    for (let k = 0; k < 8 && sent < LEDS_PER_TICK; k++) {
        sent += buttonLed(CC_KNOB1 + k, !ignoreFree && freeKnob(k) ? COL.off : knobColor);
    }
    if (sent < LEDS_PER_TICK) sent += buttonLed(CC_REC, st.bounce || st.liveTake ? COL.rec : COL.off);
}

/* ---------- display ---------- */

const BLACK_KEYS = [1, 3, 6, 8, 10];

function drawBig(text, y) {
    if (bigFont) set_font(BIG_FONT);
    if (bigFont && text_width(text) > 128) set_font(DEFAULT_FONT);
    print(0, y, text, 1);
    if (bigFont) set_font(DEFAULT_FONT);
}

/* The progression along the bottom, starting near the playing chord, which is shown inverted. */
function drawSequence(y) {
    const order = playOrder(), cur = playingStep();
    let start = Math.max(0, order.indexOf(cur) - 1);
    let x = 0;
    for (let k = start; k < order.length; k++) {
        const name = st.mems[order[k]].name, w = text_width(name);
        if (x + w > 128) break;
        if (order[k] === cur) { fill_rect(x, y - 1, w + 2, 10, 1); print(x + 1, y, name, 0); }
        else print(x + 1, y, name, 1);
        x += w + 6;
    }
}

/*
 * Holding a step shows the active knob layer (Unshifted, Shift, Copy, Mute, Sample) for that
 * chord's snapshot, matching the 8 knob LEDs underneath.
 */
function drawStep(s) {
    const m = st.mems[s];
    const active = activeLayer();
    fill_rect(0, 0, 128, 11, 1);
    const layer = active === 'none'
        ? '  ' + m.name
        : (active === 'sample' ? ': LANE ' + (st.euclLane + 1) : ': ' + active.toUpperCase());
    print(2, 2, 'STEP ' + (s + 1) + layer, 0);
    knobMap(m).forEach(([text, own], k) => {
        const x = k % 2 ? 66 : 0, y = 13 + Math.floor(k / 2) * 10;
        if (own) { fill_rect(x, y - 1, text_width(text) + 3, 10, 1); print(x + 1, y, text, 0); }
        else print(x + 1, y, text, 1);
    });
    if (active === 'sample') {
        const lane = perfFor(m).eucl[st.euclLane];
        print(0, 55, lane && lane.events > 0 ? 'ACTIVE' : 'EMPTY', 1);
    } else {
        print(0, 55, voicingLabel(m), 1);
    }
    if (active !== 'none') print(128 - text_width(m.name), 55, m.name, 1);
}

function drawKnobMap() {
    const active = activeLayer();
    fill_rect(0, 0, 128, 11, 1);
    const title = active === 'none'
        ? 'KNOBS'
        : (active === 'sample' ? 'SAMPLE: LANE ' + (st.euclLane + 1) : active.toUpperCase() + ' + KNOBS');
    print(2, 2, title, 0);
    knobMap().forEach(([text, own], k) => {
        const x = k % 2 ? 66 : 0, y = 13 + Math.floor(k / 2) * 10;
        if (own) { fill_rect(x, y - 1, text_width(text) + 3, 10, 1); print(x + 1, y, text, 0); }
        else print(x + 1, y, text, 1);
    });
    if (active === 'sample') {
        const lane = activePerf().eucl[st.euclLane];
        const status = lane && lane.events > 0 ? 'ACTIVE (' + lane.events + '/' + lane.steps + ')' : 'EMPTY (OFF)';
        print(0, 55, status, 1);
        return;
    }
    print(0, 55, active !== 'none' ? 'TAP MENU: SETTINGS' : '6 SHIFT LAYERS READY', 1);
}

function drawSettings() {
    const s = st.settings;
    const win = 5;
    const start = clamp(s.i - 2, 0, Math.max(0, SETTINGS.length - win));
    fill_rect(0, 0, 128, 11, 1);
    print(2, 2, 'SETTINGS', 0);
    for (let row = 0; row < win && start + row < SETTINGS.length; row++) {
        const i = start + row;
        const name = SETTINGS[i];
        const y = 13 + row * 10, value = settingValue(i);
        const vx = 127 - text_width(value);
        if (i === s.i && !s.edit) { fill_rect(0, y - 1, 128, 10, 1); print(1, y, name, 0); print(vx, y, value, 0); continue; }
        print(1, y, (i === s.i ? '>' : '') + name, 1);
        if (i === s.i) { fill_rect(vx - 2, y - 1, 129 - vx, 10, 1); print(vx, y, value, 0); }
        else print(vx, y, value, 1);
    }
}

function liveLabel(l) {
    if (l.stage === 'rec') return l.started ? 'REC LIVE' : 'COUNT-IN';
    return { stop: 'STOPPING', select: 'SELECTING', arm: 'ARMING', running: 'STARTING', ending: 'SAVING' }[l.stage];
}

function headline() {
    const b = st.bounce;
    if (b) {
        const pass = b.passes[b.pass];
        const what = { stop: 'STOPPING', select: 'SELECTING', arm: 'ARMING', wait: 'WAITING', running: 'STARTING', play: 'REC', after: 'SAVING' }[b.stage];
        return what + ' ' + pass.label + ' T' + (pass.track + 1);
    }
    if (st.liveTake) return liveLabel(st.liveTake) + ' T' + (st.liveTake.track + 1);
    if (st.player) return st.player.waiting ? 'WAITING' : 'PLAYING';
    return keyLabel() + (cfg.keyLock ? '' : ' FREE') + (cfg.strike ? ' PICK' : '');
}

function draw() {
    clear_screen();
    if (bigFont) set_font(DEFAULT_FONT);

    if (st.heldStep >= 0 && st.mems[st.heldStep]) { drawStep(st.heldStep); return; }
    if (st.menu && st.menu.shown) { drawKnobMap(); return; }
    if (st.sample && !st.settings) { drawKnobMap(); return; }
    if (st.toast && Date.now() < st.toast.until) {
        fill_rect(0, 0, 128, 11, 1);
        print(2, 2, st.toast.title, 0);
        if (st.toast.lines) st.toast.lines.forEach((line, i) => print(0, 14 + i * 10, line, 1));
        else drawBig(st.toast.value, 22);
        return;
    }
    st.toast = null;
    if (st.settings) { drawSettings(); return; }

    const head = headline();
    const mode = cfg.sound === S_MUTED ? 'MUTED'
        : (usesRate() ? MODES[cfg.mode] + ' ' + RATES[cfg.rate][0] : MODES[cfg.mode] + (cfg.mode === M_STRUM ? ' ' + cfg.strumMs : ''))
          + (cfg.sound === S_HOLD ? ' H' : '');
    print(128 - text_width(mode), 0, mode, 1);
    const room = 124 - text_width(mode);
    print(0, 0, text_width(head) > room ? head.slice(0, Math.max(3, Math.floor(room / 6))) : head, 1);

    drawBig(st.name, 13);

    const y = 40;
    for (let m = 36; m < 96; m++) {
        const x = (4 + (m - 36) * 2) | 0;
        const black = BLACK_KEYS.includes(m % 12);
        if (m % 12 === 0) fill_rect(x, y - 3, 1, 2, 1);
        if (st.notes.includes(m)) fill_rect(x, y, 2, 7, 1);
        else if (st.bassOn && m === st.bassNote) fill_rect(x, y + 4, 2, 3, 1);
        else set_pixel(x, black ? y + 2 : y + 6, 1);
    }

    const held = st.heldStep >= 0 && st.mems[st.heldStep];
    if (held) { print(0, 54, voicingLabel(held), 1); return; }
    if (st.shift) { print(0, 54, 'SAVE TO STEP', 1); return; }
    if (st.del) { print(0, 54, 'CLEAR STEP', 1); return; }
    if (memOrder().length) { drawSequence(55); return; }
}

/* ---------- lifecycle ---------- */

globalThis.init = function () {
    invalidateLedCache();
    ledShown.fill(-1);
    st.btnLeds = {};
    bigFont = typeof set_font === 'function' && !!set_font(BIG_FONT);
    if (bigFont) set_font(DEFAULT_FONT);
    loadState();
    applyTheme();
    readMoveInfo();
    st.homeTrack = selectedTrack();
    readInputModes();
    requestSelect();
    st.dirty = true;
    console.log('pollen: init, set ' + st.setId + ', ' + st.mems.filter(Boolean).length + ' memories');
};

globalThis.tick = function () {
    flushQueue();
    flushOut();
    flushControls();
    tickPlusMinus();
    if (st.menu && !st.menu.shown && Date.now() - st.menu.at >= MENU_HOLD_MS) { st.menu.shown = true; st.dirty = true; }
    if (st.ticks % CLOCK_READ_TICKS === 0) { readClock(); if (st.trackHeld >= 0) readMoveInfo(); }
    followTransport();
    tickBounce();
    tickLive();
    tickPlayer();
    tickArp();
    tickChordLoop();
    repaintIfDue();
    updateLeds();
    if (++st.ticks % 172 === 0) {
        readMoveInfo();
        tickSelect();
        if (cfg.dirtyAt && Date.now() - cfg.dirtyAt > 1500) { delete cfg.dirtyAt; saveSettings(); }
        if (st.memsAt && Date.now() - st.memsAt > 800) saveMems();
    }
    if (st.ticks % 1720 === 0 && !st.bounce) {
        readInputModes();
        if (currentSetId() !== st.setId) {
            if (st.memsAt) saveMems();
            st.player = null; loadMems(); requestSelect(); st.dirty = true;
        }
    }
    if (st.toast && Date.now() >= st.toast.until) st.dirty = true;
    if (st.dirty) { draw(); st.dirty = false; }
};

globalThis.onMidiMessageInternal = function (data) {
    if (isNoiseMessage(data)) return;
    const type = data[0] & 0xf0, d1 = data[1], d2 = data[2];
    if (isEcho(type, d1, d2)) return;

    if (st.bounce) {
        if (type === 0xb0 && d1 === CC_REC && d2 > 0) cancelBounce();
        if (type === 0xb0 && d1 === CC_SHIFT && d2 > 0) toggleLayer('shift');
        if (type === 0xb0 && d1 === CC_MENU && d2 === 0) st.menu = null;
        return;
    }
    if (type === 0x90 || type === 0x80) {
        const on = type === 0x90 && d2 > 0;
        if (d1 < 8) {
            if (!on || freeKnob(d1)) return;
            toast(knobTitle(d1), knobValue(d1));
            return;
        }
        if (d1 < 10) return;
        if (d1 >= STEP0 && d1 < STEP0 + 16) { if (on) stepDown(d1 - STEP0, d2); else stepUp(d1 - STEP0); return; }
        if (d1 < PAD0 || d1 > PAD0 + 31) return;
        if (on) padDown(d1 - PAD0, d2);
        else padUp(d1 - PAD0);
        return;
    }
    if (type !== 0xb0) return;
    const press = d2 > 0;
    if (d1 === CC_SHIFT) { if (press) toggleLayer('shift'); }
    else if (d1 === CC_COPY) { if (press) toggleLayer('copy'); }
    else if (d1 === CC_SAMPLE) { if (press) toggleLayer('sample'); }
    else if (d1 === CC_CAPTURE) { if (press) toggleLayer('capture'); }
    else if (d1 === CC_LOOP) { if (press) toggleLayer('loop'); }
    else if (d1 === CC_DELETE && press && st.shift) { st.del = true; st.dirty = true; panic(); }
    else if (d1 === CC_DELETE) { st.del = press; st.dirty = true; }
    else if (d1 === CC_UNDO && press && st.shift) { st.undoHeld = true; st.dirty = true; pressButton(CC_UNDO); toast('MOVE', 'UNDO'); }
    else if (d1 === CC_UNDO && press) { st.undoHeld = true; st.dirty = true; undo(); }
    else if (d1 === CC_UNDO) { st.undoHeld = false; st.dirty = true; }
    else if (d1 === CC_MUTE) { if (press) toggleLayer('mute'); }
    else if (d1 >= CC_TRACK1 - 3 && d1 <= CC_TRACK1) { if (press) trackDown(CC_TRACK1 - d1); else trackUp(CC_TRACK1 - d1); }
    else if (d1 === CC_VOLUME && st.trackHeld >= 0) trackVolume();
    else if (d1 === CC_MENU && press) st.menu = { at: Date.now(), shown: false, used: false };
    else if (d1 === CC_MENU) { if (st.menu && !st.menu.shown && !st.menu.used) toggleSettings(); st.menu = null; st.dirty = true; }
    else if (d1 === CC_BACK && press && st.shift) exitBloom();
    else if (d1 === CC_BACK && press && st.settings) toggleSettings();
    else if (d1 === CC_PLAY && press && st.liveTake) stopLive();
    else if (d1 === CC_PLAY && press) playButton();
    else if (d1 === CC_REC && press) { if (st.liveTake) stopLive(); else if (st.shift) startBounce(); else startLive(); }
    else if (d1 === CC_LEFT || d1 === CC_RIGHT) { if (press) navigate(d1 === CC_RIGHT ? 1 : -1); else navigateUp(); }
    else if (d1 === CC_UP || d1 === CC_DOWN) { if (press) plusMinusDown(d1 === CC_UP ? 1 : -1); else plusMinusUp(); }
    else if (d1 === CC_VOLUME && st.heldStep >= 0 && st.mems[st.heldStep]) stepVol(st.heldStep, decodeDelta(d2));
    else if (d1 === CC_JOG) {
        const d = decodeDelta(d2);
        if (d && st.settings && st.heldStep < 0) settingsWheel(Math.sign(d));
        else if (d) wheel(Math.sign(d));
    } else if (d1 === CC_JOG_CLICK && press) {
        if (st.heldStep >= 0) plainStep(st.heldStep);
        else if (st.settings) { st.settings.edit = !st.settings.edit; st.dirty = true; }
        else if (st.shift) toggleKeyLock();
        else toggleSmooth();
    } else if (d1 >= CC_KNOB1 && d1 <= CC_KNOB8) {
        knob(d1 - CC_KNOB1, decodeDelta(d2));
    }
};

globalThis.onMidiMessageExternal = function () {};

/*
 * On exit Schwung repaints Move's LEDs from a snapshot taken when Bloom opened, so anything
 * Move changed underneath (above all the selected track, which Bloom switches) would stay
 * stale on the pads. Handing Move back the track it had keeps the snapshot true.
 */
function restoreHomeTrack() {
    const home = st.homeTrack;
    if (home < 0 || home > 3 || selectedTrack() === home) return;
    injectToMove([0x0b, 0xb0, CC_TRACK1 - home, 127]);
    injectToMove([0x0b, 0xb0, CC_TRACK1 - home, 0]);
}

function exitBloom() {
    if (typeof host_exit_module === 'function') host_exit_module();
    else if (typeof host_return_to_menu === 'function') host_return_to_menu();
    else toast('EXIT', 'UNSUPPORTED');
}

globalThis.onUnload = function () {
    st.player = null;
    st.bounce = null;
    st.liveTake = null;
    allNotesOff();
    while (st.out.length) move_midi_inject_to_move(st.out.shift());
    for (let n = 0; n < 64 && st.usbOut.length; n++) flushUsb();
    restoreHomeTrack();
    ownVolumeKnob(false);
    delete cfg.dirtyAt;
    saveSettings();
    if (st.memsAt) saveMems();
};

/* Clean bridge for the browser Strum Engine panel (unused on Ableton Move). */
globalThis.__bloomStrum = {
    options: {
        modes: MODES,
        rates: RATES.map(r => r[0]),
        dirs: STRUM_DIRS,
        moves: STRUM_MOVES,
        spreads: VOICINGS,
        voicings: VOICINGS,
        octaves: OCTAVES,
        harmonies: HARMONIES,
        curves: STRUM_CURVES,
        ramps: STRUM_RAMPS
    },
    get: () => ({
        mode: cfg.mode,
        rate: cfg.rate,
        strumMs: cfg.strumMs,
        strumDir: cfg.strumDir,
        strumMove: cfg.strumMove,
        spread: cfg.spread,
        octaves: cfg.octaves,
        harmony: cfg.harmony,
        strumCurve: cfg.strumCurve,
        strumRamp: cfg.strumRamp,
        feel: cfg.feel,
        strumSeed: cfg.strumSeed
    }),
    set(patch) {
        const prevMode = cfg.mode;
        const prevSpread = cfg.spread;
        const prevOctaves = cfg.octaves;
        const prevHarmony = cfg.harmony;
        if (patch.mode != null) setPlayMode(Number(patch.mode));
        if (patch.rate != null) cfg.rate = clamp(Number(patch.rate), 0, RATES.length - 1);
        if (patch.strumMs != null) cfg.strumMs = clamp(Number(patch.strumMs), 5, 500);
        if (patch.strumDir != null) cfg.strumDir = clamp(Number(patch.strumDir), 0, STRUM_DIRS.length - 1);
        if (patch.strumMove != null) cfg.strumMove = clamp(Number(patch.strumMove), 0, STRUM_MOVES.length - 1);
        if (patch.spread != null) cfg.spread = clamp(Number(patch.spread), 0, VOICINGS.length - 1);
        if (patch.octaves != null) cfg.octaves = clamp(Number(patch.octaves), 0, OCTAVES.length - 1);
        if (patch.harmony != null) cfg.harmony = clamp(Number(patch.harmony), 0, HARMONIES.length - 1);
        if (patch.strumCurve != null) cfg.strumCurve = clamp(Number(patch.strumCurve), 0, STRUM_CURVES.length - 1);
        if (patch.strumRamp != null) cfg.strumRamp = clamp(Number(patch.strumRamp), 0, STRUM_RAMPS.length - 1);
        if (patch.feel != null) cfg.feel = clamp(Number(patch.feel), 0, 10);
        if (patch.strumSeed != null) cfg.strumSeed = clamp(Number(patch.strumSeed), 1, 99);
        cfg.dirtyAt = Date.now();
        saveSettings();
        if (st.arp) refreshArp();
        if ((prevMode !== cfg.mode || prevSpread !== cfg.spread || prevOctaves !== cfg.octaves || prevHarmony !== cfg.harmony) && (st.rootDown || st.latched)) {
            const l = st.latched; allNotesOff(); replayHeld(); st.latched = l;
        }
        st.dirty = true;
        return globalThis.__bloomStrum.get();
    }
};
