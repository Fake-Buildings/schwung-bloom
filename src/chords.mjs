/*
 * Bloom chord theory: naming, building, voicing, Key mode.
 * Pure functions, no Schwung bindings, so it can be tested with node.
 */

export const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const QUAL = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], sus: [0, 5, 7], sus2: [0, 2, 7], aug: [0, 4, 8] };
export const EXT = {
    '6': 9, 'm7': 10, 'M7': 11, '9': 14,
    'b9': 13, '#9': 15, '11': 17, '#11': 18, 'b13': 20, '13': 21
};

export const MAJOR = [0, 2, 4, 5, 7, 9, 11];
export const MINOR = [0, 2, 3, 5, 7, 8, 10];

/* Move's scale list (the same as Live's), keyed by lowercase name without spaces. */
export const SCALES = {
    major: MAJOR, minor: MINOR,
    dorian: [0, 2, 3, 5, 7, 9, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
    phrygian: [0, 1, 3, 5, 7, 8, 10], locrian: [0, 1, 3, 5, 6, 8, 10],
    wholetone: [0, 2, 4, 6, 8, 10], halfwholedim: [0, 1, 3, 4, 6, 7, 9, 10], wholehalfdim: [0, 2, 3, 5, 6, 8, 9, 11],
    minorblues: [0, 3, 5, 6, 7, 10], minorpentatonic: [0, 3, 5, 7, 10], majorpentatonic: [0, 2, 4, 7, 9],
    harmonicminor: [0, 2, 3, 5, 7, 8, 11], harmonicmajor: [0, 2, 4, 5, 7, 8, 11], dorian4: [0, 2, 3, 6, 7, 9, 10],
    phrygiandominant: [0, 1, 4, 5, 7, 8, 10], melodicminor: [0, 2, 3, 5, 7, 9, 11], lydianaugmented: [0, 2, 4, 6, 8, 9, 11],
    lydiandominant: [0, 2, 4, 6, 7, 9, 10], superlocrian: [0, 1, 3, 4, 6, 8, 10], '8tonespanish': [0, 1, 3, 4, 5, 6, 8, 10],
    bhairav: [0, 1, 4, 5, 7, 8, 11], hungarianminor: [0, 2, 3, 6, 7, 8, 11], hirajoshi: [0, 2, 3, 7, 8],
    insen: [0, 1, 5, 7, 10], iwato: [0, 1, 5, 6, 10], kumoi: [0, 2, 3, 7, 9], pelogselisir: [0, 1, 3, 7, 8],
    pelogtembung: [0, 1, 5, 7, 8], messiaen3: [0, 2, 3, 4, 6, 7, 8, 10, 11], messiaen4: [0, 1, 2, 5, 6, 7, 8, 11],
    messiaen5: [0, 1, 5, 6, 7, 11], messiaen6: [0, 2, 4, 5, 6, 8, 10, 11], messiaen7: [0, 1, 2, 3, 5, 6, 7, 8, 9, 11]
};

/* Scale for a name as Move reports it ("Harmonic Minor", "Dorian #4"); null when unknown. */
export function scaleFor(name) {
    const key = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return SCALES[key] || null;
}

export function chordName(root, q, ext) {
    const h = k => ext.has(k), e6 = h('6'), e7 = h('m7'), eM = h('M7'), e9 = h('9');
    let s;
    if (q === 'min') s = e7 && e9 ? 'm9' : eM && e9 ? 'm(maj9)' : e7 ? 'm7' : eM ? 'm(maj7)' : e6 && e9 ? 'm6/9' : e6 ? 'm6' : e9 ? 'm(add9)' : 'm';
    else if (q === 'dim') s = (e6 ? 'dim7' : e7 ? 'm7b5' : 'dim') + (e9 ? '(add9)' : '');
    else if (q === 'aug') s = 'aug' + (e7 ? '7' : eM ? '(maj7)' : '') + (e9 ? '(add9)' : '');
    else if (q === 'sus2') s = e7 ? '7sus2' : eM ? 'maj7sus2' : e6 ? '6sus2' : 'sus2';
    else if (q === 'sus') s = e7 && e9 ? '9sus4' : e7 ? '7sus4' : eM ? 'maj7sus4' : e9 ? 'sus4(add9)' : e6 ? '6sus4' : 'sus4';
    else s = e7 && e9 ? '9' : eM && e9 ? 'maj9' : e7 ? '7' : eM ? 'maj7' : e6 && e9 ? '6/9' : e6 ? '6' : e9 ? 'add9' : '';

    const upper = ['b9', '#9', '11', '#11', 'b13', '13'].filter(h);
    if (upper.length) {
        const labels = upper.map(u => {
            if (u === '11') return (e7 || eM) ? 'add11' : 'add11';
            if (u === '13') return (e7 || eM) ? '13' : 'add13';
            return u;
        });
        if (upper.length === 1) {
            const l = labels[0];
            s += (s.endsWith('7') || s.endsWith('9')) && (l === 'b9' || l === '#9' || l === '#11' || l === 'b13')
                ? l
                : '(' + l + ')';
        } else {
            s += '(' + labels.join(',') + ')';
        }
    }
    return NAMES[((root % 12) + 12) % 12] + s;
}

/*
 * Triad quality of a scale degree, built from the notes the scale actually has, or null
 * when rel isn't in the scale. Works for modes, harmonic minor and pentatonics alike.
 */
export function diatonicQuality(rel, scale) {
    const has = i => scale.includes((((rel + i) % 12) + 12) % 12);
    if (!has(0)) return null;
    if (has(4) && has(7)) return 'maj';
    if (has(3) && has(7)) return 'min';
    if (has(3) && has(6)) return 'dim';
    if (has(4) && has(8)) return 'aug';
    if (has(5) && has(7)) return 'sus';
    return has(3) ? 'min' : 'maj';
}

/* Positive v moves the lowest note up an octave v times; negative moves the top note down. */
export function invert(notes, v) {
    const n = notes.slice().sort((a, b) => a - b);
    for (let i = 0; i < Math.abs(v); i++) {
        if (v > 0) n.push(n.shift() + 12); else n.unshift(n.pop() - 12);
        n.sort((a, b) => a - b);
    }
    return n;
}

const center = n => n.reduce((a, b) => a + b, 0) / n.length;

/*
 * Build a chord.
 *   pc      root pitch class (0..12; 12 is the high C pad)
 *   q       'maj' | 'min' | 'dim' | 'sus' | 'sus2' | 'aug'
 *   ext     Set of '6' | 'm7' | 'M7' | '9'
 *   opts    { oct, voicing, prev (notes of previous chord, for smooth voice-leading) }
 */
export const HARMONIES = ['TERTIAL', 'QUARTAL', 'DIA 4THS', 'QUINTAL', 'SO WHAT', 'SECUNDAL'];

function diatonicIntervals(pc, keyRoot, scale, stepSize, count) {
    const sc = Array.isArray(scale) && scale.length >= 5 ? scale : MAJOR;
    const rel = pcOf(pc - (keyRoot || 0));
    const idx = sc.indexOf(rel);
    if (idx < 0) return stepSize === 3 ? [0, 5, 10, 15] : [0, 2, 4, 5];
    const iv = [];
    for (let k = 0; k < count; k++) {
        const pos = idx + k * stepSize;
        const oct = Math.floor(pos / sc.length);
        const deg = sc[pos % sc.length];
        iv.push((deg + oct * 12) - rel);
    }
    return iv;
}

export function buildChord(pc, q, ext, opts = {}) {
    const oct = opts.oct || 0;
    const harm = opts.quartal ? 1 : (opts.harmony || 0);
    let baseIv;
    let suffix = null;
    if (harm === 1) { baseIv = [0, 5, 10, 15]; suffix = '4th'; }
    else if (harm === 2) { baseIv = diatonicIntervals(pc, opts.keyRoot, opts.scale, 3, 4); suffix = 'd4th'; }
    else if (harm === 3) { baseIv = [0, 7, 14]; suffix = '5th'; }
    else if (harm === 4) { baseIv = [0, 5, 10, 15, 19]; suffix = 'SW'; }
    else if (harm === 5) { baseIv = diatonicIntervals(pc, opts.keyRoot, opts.scale, 1, 4); suffix = '2nd'; }
    else { baseIv = QUAL[q]; }
    const iv = harm === 0
        ? [...new Set([...baseIv, ...[...ext].map(e => EXT[e])])].sort((a, b) => a - b)
        : [...new Set(baseIv)].sort((a, b) => a - b);
    const base = iv.map(i => 60 + 12 * oct + pc + i);
    let v = opts.voicing || 0;
    if (opts.prev && opts.prev.length) {
        const target = center(opts.prev);
        let best = 0, bestD = Infinity;
        /* Only voicings within a fifth of root position, or chords drift away from the octave. */
        const home = center(base);
        for (let k = -4; k <= 6; k++) {
            const c = center(invert(base, k));
            if (Math.abs(c - home) > 7) continue;
            const d = Math.abs(c - target);
            if (d < bestD) { bestD = d; best = k; }
        }
        v += best;
    }
    const notes = invert(base, v).filter(n => n >= 0 && n <= 127);
    const bass = 36 + 12 * Math.max(-1, Math.min(1, oct)) + pcOf(pc);
    const name = suffix ? NAMES[pcOf(pc)] + suffix : chordName(pc, q, ext);
    return { notes, bass, name, voicing: v };
}

const pcOf = n => ((n % 12) + 12) % 12;
const pick = (rnd, list) => list[Math.floor(rnd() * list.length) % list.length];

function weighted(rnd, items) {
    const total = items.reduce((a, [, w]) => a + w, 0);
    let r = rnd() * total;
    for (const [v, w] of items) if ((r -= w) < 0) return v;
    return items[items.length - 1][0];
}

function quality(pc, keyRoot, scale) { return diatonicQuality(pc - keyRoot, scale); }

/*
 * The two chord rows run up the key's scale from its root to the octave: majors below,
 * minors above (diminished where the key has it). turn shifts the row by semitones.
 * Roots stay ascending, so a pc may be negative or above 11; use pcOf to compare.
 */
export function padChord(keyRoot, scale, turn, row, col) {
    const base = scale.length === 7 ? scale : (scale.includes(3) && !scale.includes(4) ? MINOR : MAJOR);
    let start = keyRoot + turn;
    if (start > 6) start -= 12;
    if (start < -6) start += 12;
    const pc = start + (col === 7 ? 12 : base[col]);
    const dq = quality(pcOf(pc), keyRoot, scale);
    if (row === 0) return { pc, q: 'maj', inKey: dq === 'maj' };
    return { pc, q: dq === 'dim' ? 'dim' : 'min', inKey: dq === 'min' || dq === 'dim' };
}

/* Scale degrees, 1-based. Common pop, rock and film progressions. */
const MAJOR_PROGS = [
    [1, 5, 6, 4], [6, 4, 1, 5], [1, 6, 4, 5], [1, 4, 6, 5], [4, 1, 5, 6], [2, 5, 1, 6], [3, 6, 1, 5],
    [1, 3, 4, 5], [6, 5, 4, 5], [1, 4, 1, 5], [6, 2, 5, 1], [1, 5, 4, 4], [4, 5, 3, 6], [1, 6, 2, 5],
    [4, 6, 5, 1], [1, 3, 6, 4]
];
const MINOR_PROGS = [
    [1, 6, 3, 7], [1, 4, 7, 3], [1, 7, 6, 7], [1, 6, 4, 5], [1, 4, 5, 1], [6, 7, 1, 1], [1, 3, 7, 6],
    [4, 1, 7, 6], [1, 7, 6, 5], [6, 4, 1, 5], [1, 4, 6, 5], [1, 6, 7, 1]
];

/*
 * A progression of n chords (4 or 8) in the key: [{pc, q}]. Now and then it borrows a chord
 * (iv or bVII in major, a major V in minor), the way songs often do.
 */
export function makeProgression(keyRoot, scale, n, rnd = Math.random) {
    const minor = scale.includes(3) && !scale.includes(4);
    const base = scale.length === 7 ? scale : (minor ? MINOR : MAJOR);
    const progs = minor ? MINOR_PROGS : MAJOR_PROGS;
    const degrees = pick(rnd, progs).slice();
    if (n > 4) {
        const second = rnd() < 0.5 ? degrees.slice() : pick(rnd, progs).slice();
        if (second.join() === degrees.join()) second[3] = pick(rnd, [4, 5, 6].filter(d => d !== degrees[3]));
        degrees.push(...second);
    }
    const chords = degrees.map(d => {
        const pc = pcOf(keyRoot + base[d - 1]);
        return { pc, q: diatonicQuality(base[d - 1], base) || 'maj' };
    });
    if (rnd() < 0.3) {
        const i = 1 + Math.floor(rnd() * (chords.length - 1));
        const rel = pcOf(chords[i].pc - keyRoot);
        if (!minor && rel === 5) chords[i] = { pc: chords[i].pc, q: 'min' };
        else if (!minor && rel === 7) chords[i] = { pc: pcOf(keyRoot + 10), q: 'maj' };
        else if (minor && rel === 7) chords[i] = { pc: chords[i].pc, q: 'maj' };
    }
    return chords;
}

/* Extra colour for a chord, by its base quality. Dominant chords lean toward a 7th. */
function pickColor(q, dominant, rnd) {
    if (q === 'maj') return weighted(rnd, [
        [{ q, ext: [] }, 4], [{ q, ext: ['9'] }, 2], [{ q, ext: ['M7'] }, dominant ? 0.5 : 2], [{ q, ext: ['m7'] }, dominant ? 4 : 0.5],
        [{ q, ext: ['6'] }, 1], [{ q, ext: ['M7', '9'] }, dominant ? 0.3 : 1], [{ q: 'sus2', ext: [] }, 1], [{ q: 'sus', ext: [] }, 1],
        [{ q: 'sus', ext: ['m7'] }, dominant ? 1.5 : 0]
    ]);
    if (q === 'min') return weighted(rnd, [
        [{ q, ext: [] }, 4], [{ q, ext: ['m7'] }, 3], [{ q, ext: ['9'] }, 1], [{ q, ext: ['m7', '9'] }, 1.5], [{ q, ext: ['6'] }, 0.5],
        [{ q: 'sus2', ext: [] }, 0.7]
    ]);
    if (q === 'dim') return weighted(rnd, [[{ q, ext: [] }, 2], [{ q, ext: ['m7'] }, 2]]);
    return { q, ext: [] };
}

/* Notes, bass and name of a stored chord {pc, q, ext, oct, voicing, open, bassDeg}. */
export function renderChord(m, ctx = {}) {
    const c = buildChord(m.pc, m.q, new Set(m.ext || []), {
        oct: m.oct || 0,
        voicing: m.voicing || 0,
        quartal: !!m.quartal,
        harmony: m.harmony != null ? m.harmony : (ctx.harmony || 0),
        keyRoot: ctx.keyRoot || 0,
        scale: ctx.scale || MAJOR
    });
    let notes = c.notes;
    if (m.open && notes.length > 2) notes = notes.map((n, i) => (i % 2 ? n + 12 : n)).filter(n => n <= 127).sort((a, b) => a - b);
    const targetPc = m.slashPc != null ? pcOf(m.slashPc) : pcOf(m.pc + (QUAL[m.q][m.bassDeg || 0] || 0));
    const bass = 36 + 12 * Math.max(-1, Math.min(1, m.oct || 0)) + targetPc;
    const showSlash = targetPc !== pcOf(m.pc);
    return { ...m, notes, bass, name: c.name + (showSlash ? '/' + NAMES[targetPc] : '') };
}

export const SUB_MODES = [
    'V/X', 'TRITONE SUB', 'ii/X', 'bVII/X', 'vii°7/X', 'IV/X', 'iv/X',
    'REL MIN/MAJ', 'PARALLEL',
    '+m3', '-m3', '+M3', '-M3',
    'bII NEAP', 'bIII', 'bVI', 'bV TRITONE', 'AUG/#5', 'DIM7', 'QUARTAL',
    'RAND DIAT', 'RAND JAZZ', 'RAND MEDIANT', 'RAND NEOSOUL', 'RAND REHARM', 'RAND ALL'
];

export const SLASH_MODES = [
    'CYCLE', '3RD', '5TH', '7TH', '9TH', 'PEDAL I', 'PEDAL V', 'STEP DOWN', 'RANDOM'
];

const NEOSOUL_VOICINGS = [
    m => ({ pc: pcOf(m.pc + 2), q: 'min', baseQ: 'min', ext: ['m7', '9'] }),              // ii9
    m => ({ pc: pcOf(m.pc + 5), q: 'maj', baseQ: 'maj', ext: ['M7', '9', '#11'] }),       // Lydian IVmaj9#11
    m => ({ pc: pcOf(m.pc + 8), q: 'maj', baseQ: 'maj', ext: ['M7', '9', '#11'] }),       // bVImaj9#11
    m => ({ pc: pcOf(m.pc), q: 'min', baseQ: 'min', ext: ['m7', '9', '11'] }),            // m11
    m => ({ pc: pcOf(m.pc + 9), q: 'min', baseQ: 'min', ext: ['m7', '9', '11'] }),        // vim11
    m => ({ pc: pcOf(m.pc + 7), q: 'sus', baseQ: 'sus', ext: ['m7', '9'] }),              // V9sus4
    m => ({ pc: pcOf(m.pc + 10), q: 'sus', baseQ: 'sus', ext: ['m7', '9'] }),             // bVII9sus4
    m => ({ pc: pcOf(m.pc + 3), q: 'maj', baseQ: 'maj', ext: ['M7', '9'] }),              // bIIImaj9
    m => ({ pc: pcOf(m.pc + 7), q: 'maj', baseQ: 'maj', ext: ['m7', '#9', 'b13'] }),      // V7#9b13
    m => ({ pc: pcOf(m.pc + 1), q: 'maj', baseQ: 'maj', ext: ['m7', '#9', 'b13'] }),      // bII7#9b13
    m => ({ pc: pcOf(m.pc), q: 'min', baseQ: 'min', ext: ['M7', '9'] }),                  // m(maj9)
    m => ({ pc: pcOf(m.pc + 10), q: 'maj', baseQ: 'maj', ext: ['m7', '9', '13'] })        // bVII13
];

/* Apply a harmonic substitution / shift relative to chord descriptor m (pure, low CPU). */
export function applySub(m, subIdx, keyRoot = 0, scale = MAJOR, pickVal = 0) {
    const pc = pcOf(m.pc);
    const ext = m.ext ? m.ext.slice() : [];
    const r = Math.abs(pickVal) % 1000 / 1000;
    const choose = arr => arr[Math.floor(r * arr.length) % arr.length];

    let idx = subIdx;
    if (idx === 21) idx = choose([0, 1, 2, 3, 4]);                     // RAND JAZZ
    else if (idx === 22) idx = choose([9, 10, 11, 12]);                // RAND MEDIANT
    else if (idx === 24) idx = choose([13, 14, 15, 16, 17, 18, 19]);   // RAND REHARM (pivot/color only)
    else if (idx === 25) idx = choose([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]); // RAND ALL

    if (idx === 23) { // RAND NEOSOUL
        const ns = choose(NEOSOUL_VOICINGS)(m);
        return { ...m, ...ns, quartal: false };
    }
    if (idx === 20) { // RAND DIAT (close in-key diatonic substitute)
        const base = scale.length === 7 ? scale : MAJOR;
        const cands = [2, 4, 5, 9].map(off => {
            const np = pcOf(keyRoot + base[(base.indexOf(pcOf(pc - keyRoot)) + [1, 2, 3, 5][[2, 4, 5, 9].indexOf(off)] + 7) % 7]);
            const dq = diatonicQuality(np - keyRoot, scale) || 'min';
            return { pc: np, q: dq, baseQ: dq, ext };
        }).filter(c => c.pc !== pc);
        const picked = cands.length ? choose(cands) : { pc: pcOf(pc + 9), q: 'min', baseQ: 'min', ext };
        return { ...m, ...picked, quartal: false };
    }

    switch (idx) {
        case 0: return { ...m, pc: pcOf(pc + 7), q: 'maj', baseQ: 'maj', ext: ['m7'], quartal: false };          // V/X
        case 1: return { ...m, pc: pcOf(pc + 1), q: 'maj', baseQ: 'maj', ext: ['m7'], quartal: false };          // TRITONE SUB (bII7)
        case 2: return { ...m, pc: pcOf(pc + 2), q: 'min', baseQ: 'min', ext: ['m7'], quartal: false };          // ii/X
        case 3: return { ...m, pc: pcOf(pc + 10), q: 'maj', baseQ: 'maj', ext: ['m7'], quartal: false };         // bVII/X
        case 4: return { ...m, pc: pcOf(pc + 11), q: 'dim', baseQ: 'dim', ext: ['6'], quartal: false };          // vii°7/X
        case 5: return { ...m, pc: pcOf(pc + 5), q: 'maj', baseQ: 'maj', ext, quartal: false };                  // IV/X
        case 6: return { ...m, pc: pcOf(pc + 5), q: 'min', baseQ: 'min', ext, quartal: false };                  // iv/X
        case 7: return (m.q === 'min' || m.q === 'dim')
            ? { ...m, pc: pcOf(pc + 3), q: 'maj', baseQ: 'maj', ext, quartal: false }
            : { ...m, pc: pcOf(pc + 9), q: 'min', baseQ: 'min', ext, quartal: false };                           // REL MIN/MAJ
        case 8: return (m.q === 'min' || m.q === 'dim')
            ? { ...m, pc, q: 'maj', baseQ: 'maj', ext, quartal: false }
            : { ...m, pc, q: 'min', baseQ: 'min', ext, quartal: false };                                         // PARALLEL
        case 9: return { ...m, pc: pcOf(pc + 3), quartal: false };                                               // +m3
        case 10: return { ...m, pc: pcOf(pc + 9), quartal: false };                                              // -m3
        case 11: return { ...m, pc: pcOf(pc + 4), quartal: false };                                              // +M3
        case 12: return { ...m, pc: pcOf(pc + 8), quartal: false };                                              // -M3
        case 13: return { ...m, pc: pcOf(pc + 1), q: 'maj', baseQ: 'maj', ext: ['M7'], quartal: false };         // bII NEAP
        case 14: return { ...m, pc: pcOf(pc + 3), q: 'maj', baseQ: 'maj', ext: ['M7'], quartal: false };         // bIII
        case 15: return { ...m, pc: pcOf(pc + 8), q: 'maj', baseQ: 'maj', ext: ['M7'], quartal: false };         // bVI
        case 16: return { ...m, pc: pcOf(pc + 6), quartal: false };                                              // bV TRITONE
        case 17: return { ...m, pc, q: 'aug', baseQ: 'aug', ext, quartal: false };                               // AUG/#5
        case 18: return { ...m, pc, q: 'dim', baseQ: 'dim', ext: ['6'], quartal: false };                        // DIM7
        case 19: return { ...m, pc, q: 'sus', baseQ: 'sus', ext: [], quartal: true };                            // QUARTAL
        default: return { ...m };
    }
}

/* Compute target slash bass pitch class (0..11) for a chord descriptor and slash mode. */
export function slashBassPc(m, modeIdx, step, keyRoot = 0, pickVal = 0) {
    const pc = pcOf(m.pc);
    const tones = [...new Set([...(m.quartal ? [0, 5, 10, 15] : QUAL[m.q]), ...(m.ext || []).map(e => EXT[e])])].sort((a, b) => a - b);
    const toneAt = idx => pcOf(pc + tones[idx % tones.length]);
    switch (modeIdx) {
        case 0: return toneAt(step);                                    // CYCLE: Root -> 3rd -> 5th -> 7th -> ...
        case 1: return pcOf(pc + (QUAL[m.q][1] ?? 4));                  // 3RD
        case 2: return pcOf(pc + (QUAL[m.q][2] ?? 7));                  // 5TH
        case 3: return pcOf(pc + ((m.ext || []).includes('M7') ? 11 : 10)); // 7TH
        case 4: return pcOf(pc + 2);                                    // 9TH / 2ND
        case 5: return pcOf(keyRoot);                                   // PEDAL I
        case 6: return pcOf(keyRoot + 7);                               // PEDAL V
        case 7: return pcOf(pc - ((step % 12) || 1));                   // STEP DOWN
        case 8: {                                                       // RANDOM
            const pool = [toneAt(1), toneAt(2), toneAt(tones.length > 3 ? 3 : 0), pcOf(pc + 2), pcOf(keyRoot), pcOf(keyRoot + 7)];
            return pool[Math.abs(pickVal) % pool.length];
        }
        default: return pc;
    }
}

/* "1ST INV OPEN", for the screen. */
export function voicingLabel(m) {
    const size = new Set([...QUAL[m.q], ...(m.ext || []).map(e => EXT[e])]).size;
    const v = m.voicing || 0, inv = ((v % size) + size) % size, up = Math.floor(v / size);
    const name = inv === 0 ? 'ROOT POS' : (['1ST', '2ND', '3RD'][inv - 1] || inv + 'TH') + ' INV';
    return name + (m.open ? ' OPEN' : '') + (up > 0 ? ' HIGH' : up < 0 ? ' LOW' : '');
}

/* Inversion whose centre is nearest the previous chord's, so chords move smoothly. */
export function smoothVoicing(m, prevNotes) {
    if (!prevNotes || !prevNotes.length) return m.voicing || 0;
    return buildChord(m.pc, m.q, new Set(m.ext || []), { oct: m.oct || 0, prev: prevNotes }).voicing;
}

/*
 * A new take on a chord: colour (7ths, 9ths, sus), inversion, open spread and bass note.
 * The base quality never changes, so variations don't drift away from the progression.
 */
export function varyChord(m, keyRoot, prevNotes, rnd = Math.random) {
    const baseQ = m.baseQ || m.q;
    const color = pickColor(baseQ, pcOf(m.pc - keyRoot) === 7, rnd);
    const next = { ...m, baseQ, q: color.q, ext: color.ext, open: rnd() < 0.25 };
    next.bassDeg = weighted(rnd, [[0, 7], [1, 1.5], [2, 1.5]]);
    if (prevNotes && prevNotes.length) {
        const near = smoothVoicing(next, prevNotes);
        next.voicing = near + weighted(rnd, [[0, 5], [1, 2], [-1, 2]]);
    } else next.voicing = Math.floor(rnd() * 4) - 1;
    return renderChord(next);
}

/* ---------- CHORDimist-style strum engine helpers ---------- */

export const STRUM_DIRS = ['UP', 'DOWN', 'ALT', 'UP-DN', 'DN-UP', 'IN-OUT', 'OUT-IN', 'PAIRS', 'SHUFFLE', 'SPLIT', 'RANDOM'];
export const STRUM_MOVES = ['NORMAL', 'ROUND', 'WINDOW'];
export const STRUM_CURVES = [
    'LINEAR', 'ACCEL', 'DECEL', 'S-CURVE',
    'BOUNCE', 'SKIP', 'WAVE', 'RIPPLE',
    'PENDULUM', 'CASCADE', 'FLOAT', 'SPRING',
    'BREATH', 'SPIRAL', 'RANDOM'
];
export const STRUM_RAMPS = [
    'FLAT', 'UP', 'DOWN', 'ARCH', 'VALLEY',
    'BOUNCE', 'SKIP', 'WAVE', 'RIPPLE',
    'PENDULUM', 'CASCADE', 'FLOAT', 'SPRING',
    'BREATH', 'SPIRAL', 'RANDOM'
];
export const STRUM_SPREADS = ['CLOSE', 'OPEN', 'WIDE', 'STACK 2', 'STACK 3', 'STACK 4', 'STACK 5', 'HARP 3', 'HARP 4', 'HARP 5', 'RANDOM'];

/* Deterministic Mulberry32 PRNG for repeatable shuffled strums. */
export function seedRand(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/*
 * Spread / chord stacking voicings:
 *   0  CLOSE    original notes
 *   1  OPEN     alternating notes lifted +1 oct
 *   2  WIDE     open + top note lifted again
 *   3  STACK 2  two-octave stack
 *   4  STACK 3  three-octave stack
 *   5  STACK 4  four-octave stack
 *   6  STACK 5  five-octave stack
 *   7  HARP 3   open harp spread across 3 octaves
 *   8  HARP 4   open harp spread across 4 octaves
 *   9  HARP 5   open harp spread across 5 octaves
 *   10 RANDOM   random choice each chord (handled in ui.js)
 */
export const VOICINGS = [
    'CLOSE', 'OPEN', 'WIDE', 'DROP 2', 'DROP 3', 'DROP 2+4',
    'SHELL', 'ROOTLESS', 'SPLIT', 'TENTHS', 'POWER', 'CLUSTER', 'UPPER STR',
    'OPENTUNE', 'RANDOM'
];
export const OCTAVES = [
    '1 OCT', '2 OCT', '3 OCT', '4 OCT', '5 OCT',
    'HARP 2', 'HARP 3', 'HARP 4', 'HARP 5'
];

/* Apply a single-chord note placement voicing (0..13; RANDOM=14 picked by caller). */
export function applyVoicing(notes, voicingIdx = 0, ctx = null) {
    const base = notes.slice().sort((a, b) => a - b);
    const n = base.length;
    if (n <= 1 || voicingIdx === 0) return base;
    let out;
    switch (voicingIdx) {
        case 1: // OPEN: alternating notes lifted +1 oct
            out = base.map((p, i) => (i % 2 ? p + 12 : p));
            break;
        case 2: // WIDE: open + top note lifted +1 extra oct
            out = base.map((p, i) => (i % 2 ? p + 12 : p));
            out[out.length - 1] += 12;
            break;
        case 3: // DROP 2: 2nd from top dropped an octave
            out = base.slice();
            out[n - 2] -= 12;
            break;
        case 4: // DROP 3: 3rd from top dropped an octave (fallback to DROP 2 on dyads)
            out = base.slice();
            out[Math.max(0, n - 3)] -= 12;
            break;
        case 5: // DROP 2+4: 2nd and 4th from top dropped an octave
            out = base.slice();
            out[n - 2] -= 12;
            if (n >= 4) out[n - 4] -= 12;
            break;
        case 6: // SHELL: root, 3rd (2nd note), and top/7th
            out = n >= 3 ? [base[0], base[1], base[n - 1]] : base.slice();
            break;
        case 7: // ROOTLESS: drop lowest note
            out = n >= 3 ? base.slice(1) : base.slice();
            break;
        case 8: // SPLIT: bottom two anchored low, upper notes +1 oct
            out = base.map((p, i) => (i >= 2 ? p + 12 : p));
            break;
        case 9: // TENTHS: lift 2nd note (usually the 3rd) +1 oct above root
            out = base.map((p, i) => (i === 1 ? p + 12 : p));
            break;
        case 10: // POWER: root + 5th + octave (strips 3rd)
            out = [base[0], base[0] + 7, base[0] + 12];
            break;
        case 11: { // CLUSTER: fold all notes tightly into [root, root + 11]
            const lo = base[0];
            out = base.map(p => lo + (((p - lo) % 12) + 12) % 12);
            break;
        }
        case 12: // UPPER STR: keep lowest note, lift all upper notes +1 oct
            out = base.map((p, i) => (i === 0 ? p : p + 12));
            break;
        case 13: { // OPENTUNE: Open D guitar shape — tonicLow, 5th, root, 3rd, 5th, tonicHigh
            const hasCtx = ctx && ctx.keyRoot != null && ctx.pc != null;
            const keyRoot = pcOf(hasCtx ? ctx.keyRoot : base[0]);
            const oct = (ctx && ctx.oct) || 0;
            const tonicLow = 48 + keyRoot + 12 * oct;
            const tonicHigh = 72 + keyRoot + 12 * oct;
            let root, third, fifth, extras = [];
            if (hasCtx) {
                const chordPc = pcOf(ctx.pc);
                const rel = pcOf(chordPc - keyRoot);
                // Keep tonicLow <= fifthLow < root < third < fifth <= tonicHigh across the whole scale
                root = (rel > 6 ? 48 : 60) + keyRoot + rel + 12 * oct;
                const qIv = QUAL[ctx.q] || QUAL.maj;
                third = root + (qIv[1] ?? 4);
                fifth = root + (qIv[2] ?? 7);
                const corePcs = new Set([pcOf(root), pcOf(third), pcOf(fifth)]);
                extras = base
                    .filter(p => !corePcs.has(pcOf(p)))
                    .map(p => {
                        let nn = tonicLow + pcOf(p - tonicLow);
                        if (nn < root) nn += 12;
                        return nn;
                    });
            } else {
                root = base[0];
                third = n >= 2 ? base[1] : root + 4;
                fifth = n >= 3 ? base[2] : root + 7;
                extras = n > 3 ? base.slice(3) : [];
            }
            const fifthLow = fifth - 12;
            out = [tonicLow, fifthLow, root, third, fifth, ...extras, tonicHigh];
            break;
        }
        default:
            out = base.slice();
            break;
    }
    return [...new Set(out.filter(p => p >= 0 && p <= 127))].sort((a, b) => a - b);
}

/* Stack any voiced chord across 1-5 octaves (0..4) or open-fifth HARP 2-5 (5..8). */
export function stackOctaves(notes, octIdx = 0) {
    const base = notes.slice().sort((a, b) => a - b);
    if (!base.length || octIdx === 0) return base;
    const isHarp = octIdx >= 5;
    const octs = isHarp ? (octIdx - 3) : (octIdx + 1); // 0..4 -> 1..5, 5..8 -> 2..5
    const out = [];
    for (let o = 0; o < octs; o++) {
        base.forEach((p, i) => {
            if (isHarp && o === 0 && i === 1 && base.length >= 3) return;
            const pitch = p + 12 * o;
            if (pitch <= 127) out.push(pitch);
        });
    }
    return [...new Set(out)].sort((a, b) => a - b);
}

export function stackChordNotes(notes, spread) {
    const base = notes.slice().sort((a, b) => a - b);
    if (!base.length || spread === 0) return base;
    if (spread === 1) return base.map((n, i) => (i % 2 ? n + 12 : n)).filter(n => n <= 127).sort((a, b) => a - b);
    if (spread === 2) {
        const out = base.map((n, i) => (i % 2 ? n + 12 : n));
        out[out.length - 1] += 12;
        return out.filter(n => n <= 127).sort((a, b) => a - b);
    }
    if (spread >= 3 && spread <= 6) {
        const octs = spread - 1; // 3->2, 4->3, 5->4, 6->5 octaves
        const out = [];
        for (let o = 0; o < octs; o++) {
            base.forEach(n => { if (n + 12 * o <= 127) out.push(n + 12 * o); });
        }
        return [...new Set(out)].sort((a, b) => a - b);
    }
    // HARP 3/4/5 (7/8/9): lush open harp spread across 3, 4, or 5 octaves
    const octs = spread === 7 ? 3 : spread === 9 ? 5 : 4;
    const out = [];
    for (let o = 0; o < octs; o++) {
        base.forEach((n, i) => {
            if (o === 0 && i === 1 && base.length >= 3) return; // open low fifth
            const pitch = n + 12 * o;
            if (pitch <= 127) out.push(pitch);
        });
    }
    return [...new Set(out)].sort((a, b) => a - b);
}

/* Order notes by direction mode, then apply movement (normal, round-trip, sliding-window). */
export function orderStrumNotes(notes, dirIdx = 0, moveIdx = 0, seed = 1, altDown = false) {
    const sorted = notes.slice().sort((a, b) => a - b);
    const n = sorted.length;
    if (n <= 1) return sorted;

    let seq;
    switch (dirIdx) {
        case 1: // DOWN
            seq = sorted.slice().reverse();
            break;
        case 2: // ALT
            seq = altDown ? sorted.slice().reverse() : sorted.slice();
            break;
        case 3: // UP-DN
            seq = sorted.concat(sorted.slice(0, -1).reverse());
            break;
        case 4: // DN-UP
            seq = sorted.slice().reverse().concat(sorted.slice(1));
            break;
        case 5: { // IN-OUT
            seq = [];
            const mid = Math.floor((n - 1) / 2);
            let l = mid, r = mid + 1;
            while (l >= 0 || r < n) {
                if (l >= 0) seq.push(sorted[l--]);
                if (r < n) seq.push(sorted[r++]);
            }
            break;
        }
        case 6: { // OUT-IN
            seq = [];
            let l = 0, r = n - 1;
            while (l <= r) {
                seq.push(sorted[l++]);
                if (l <= r) seq.push(sorted[r--]);
            }
            break;
        }
        case 7: { // PAIRS (alternate pair order: [0,1, 3,2, 4,5, 7,6...])
            seq = [];
            for (let i = 0; i < n; i += 2) {
                const pairIdx = i >> 1;
                if (i + 1 < n) {
                    if (pairIdx % 2 === 1) seq.push(sorted[i + 1], sorted[i]);
                    else seq.push(sorted[i], sorted[i + 1]);
                } else seq.push(sorted[i]);
            }
            break;
        }
        case 8: { // SHUFFLE (deterministic seeded Fisher-Yates)
            seq = sorted.slice();
            const rnd = seedRand(seed);
            for (let i = seq.length - 1; i > 0; i--) {
                const j = Math.floor(rnd() * (i + 1));
                const tmp = seq[i]; seq[i] = seq[j]; seq[j] = tmp;
            }
            break;
        }
        case 9: // SPLIT (BASS+UP: bass note anchored first, upper voices roll up)
            seq = sorted.slice();
            break;
        default: // UP (0)
            seq = sorted.slice();
            break;
    }

    if (moveIdx === 1 && seq.length > 2) {
        // ROUND (round-trip without duplicating turnaround notes)
        seq = seq.concat(seq.slice(1, -1).reverse());
    } else if (moveIdx === 2 && seq.length >= 3) {
        // WINDOW (sliding 3-note overlapping window)
        const win = [];
        for (let i = 0; i <= seq.length - 3; i++) {
            win.push(seq[i], seq[i + 1], seq[i + 2]);
        }
        seq = win;
    }
    return seq;
}

/* Timing offset in ms shaped by curve (0..13 monotonic physical curves; 14 = RANDOM handled in ui.js). */
export function curveOffset(i, total, spanMs, curveIdx = 0) {
    if (total <= 1 || spanMs <= 0) return 0;
    const t = i / (total - 1);
    let eased = t;
    switch (curveIdx) {
        case 1: eased = t * t; break;                                                // ACCEL
        case 2: eased = 1 - (1 - t) * (1 - t); break;                                // DECEL
        case 3: eased = t * t * (3 - 2 * t); break;                                  // S-CURVE
        case 4: {                                                                    // BOUNCE (damped bouncing ball)
            const r = 0.68;
            eased = (1 - Math.pow(r, i)) / (1 - Math.pow(r, total - 1));
            break;
        }
        case 5: {                                                                    // SKIP (reverse bounce / opening gaps)
            const r = 0.68;
            const rn = Math.pow(r, total - 1);
            eased = (Math.pow(r, total - 1 - i) - rn) / (1 - rn);
            break;
        }
        case 6: eased = t + 0.13 * Math.sin(2 * Math.PI * t); break;                 // WAVE (single sine swell)
        case 7: eased = t + 0.065 * Math.sin(4 * Math.PI * t); break;                // RIPPLE (two wave cycles)
        case 8: eased = 0.5 * (1 - Math.cos(Math.PI * t)); break;                    // PENDULUM (harmonic swing)
        case 9: eased = t * t * t; break;                                            // CASCADE (cubic free-fall)
        case 10: eased = 1 - Math.pow(1 - t, 3); break;                              // FLOAT (zero-gravity decel)
        case 11: {                                                                   // SPRING (quick snap, damped settle)
            const b = (1 - Math.exp(-4.2 * t)) / (1 - Math.exp(-4.2));
            eased = b + 0.045 * Math.exp(-3 * t) * Math.sin(4 * Math.PI * t);
            break;
        }
        case 12: eased = t - 0.068 * Math.sin(4 * Math.PI * t); break;               // BREATH (two-pulse inhale/exhale)
        case 13: {                                                                   // SPIRAL (organic golden-ish expansion)
            const g = 1.25;
            eased = (Math.pow(g, i) - 1) / (Math.pow(g, total - 1) - 1);
            break;
        }
        default: eased = t; break;                                                   // LINEAR
    }
    return Math.max(0, Math.min(1, eased)) * spanMs;
}

/* Velocity multiplier shaped by ramp (0..14 organic physical curves; 15 = RANDOM handled in ui.js). */
export function rampFactor(i, total, rampIdx = 0) {
    if (total <= 1 || rampIdx === 0) return 1;
    const t = i / (total - 1);
    switch (rampIdx) {
        case 1: return 0.65 + 0.35 * t;                                                    // UP
        case 2: return 1.0 - 0.35 * t;                                                     // DOWN
        case 3: return 0.68 + 0.32 * Math.sin(t * Math.PI);                                // ARCH
        case 4: return 1.0 - 0.32 * Math.sin(t * Math.PI);                                 // VALLEY
        case 5: return 1.0 - 0.45 * curveOffset(i, total, 1, 4);                           // BOUNCE (fading energy)
        case 6: return 0.55 + 0.45 * curveOffset(i, total, 1, 5);                          // SKIP (rising energy)
        case 7: return 0.77 + 0.23 * Math.sin(2 * Math.PI * t);                            // WAVE (single dynamic swell)
        case 8: return 0.77 + 0.23 * Math.sin(4 * Math.PI * t);                            // RIPPLE (two wave crests)
        case 9: return 0.55 + 0.45 * curveOffset(i, total, 1, 8);                          // PENDULUM (weighted crescendo)
        case 10: return 0.55 + 0.45 * curveOffset(i, total, 1, 9);                         // CASCADE (surging swell)
        case 11: return 1.0 - 0.45 * curveOffset(i, total, 1, 10);                         // FLOAT (drifting fade)
        case 12: {                                                                         // SPRING (damped elastic bounce)
            const s = 1 - Math.exp(-3.5 * t) * Math.cos(3.5 * Math.PI * t);
            return Math.max(0.45, Math.min(1.0, 0.55 + 0.38 * s));
        }
        case 13: return 0.77 - 0.23 * Math.cos(4 * Math.PI * t);                           // BREATH (two inhale-exhale swells)
        case 14: return 0.55 + 0.45 * curveOffset(i, total, 1, 13);                        // SPIRAL (expanding crescendo)
        default: return 1;                                                                 // FLAT
    }
}

/* ---------- Euclidean sequencer helpers ---------- */

export const EUCL_TIMINGS = [
    ['1/4X', 4], ['1/2X', 2], ['1X', 1], ['3/2X', 2 / 3], ['2X', 0.5], ['3X', 1 / 3], ['4X', 0.25]
];

export const EUCL_NOTE_MODES = [
    'VOICE',
    'VOICE -1 OCT',
    'VOICE +1 OCT',
    'ROOT',
    'LOWEST',
    'HIGHEST',
    'ROUND',
    'ROUND -1 OCT',
    'ROUND +1 OCT',
    'WINDOW 2',
    'WINDOW 3',
    'PING PONG',
    'LEAP',
    'CALL/RESP',
    'FULL CHORD',
    'SHELL',
    'DYAD',
    'OCT PAIR',
    'RANDOM',
    'WALK',
    'DRIFT'
];

export const DEFAULT_EUCL_LANES = [
    { steps: 8,  events: 3, rot: 0, timing: 2, dir: 0, noteMode: 0, prob: 100, swing: 0 },
    { steps: 8,  events: 5, rot: 1, timing: 2, dir: 0, noteMode: 0, prob: 100, swing: 0 },
    { steps: 12, events: 5, rot: 2, timing: 2, dir: 0, noteMode: 0, prob: 100, swing: 0 },
    { steps: 16, events: 7, rot: 0, timing: 2, dir: 0, noteMode: 0, prob: 100, swing: 0 },
    { steps: 8,  events: 0, rot: 0, timing: 2, dir: 0, noteMode: 0, prob: 100, swing: 0 },
    { steps: 8,  events: 0, rot: 0, timing: 2, dir: 0, noteMode: 0, prob: 100, swing: 0 },
    { steps: 12, events: 0, rot: 0, timing: 2, dir: 0, noteMode: 0, prob: 100, swing: 0 },
    { steps: 16, events: 0, rot: 0, timing: 2, dir: 0, noteMode: 0, prob: 100, swing: 0 }
];

/* Evenly distribute `events` pulses across `steps` slots, rotated right by `rot`. */
export function euclidPattern(steps, events, rot = 0) {
    const s = Math.max(1, Math.min(16, Math.round(steps || 1)));
    const e = Math.max(0, Math.min(s, Math.round(events || 0)));
    if (e === 0) return new Array(s).fill(false);
    if (e >= s) return new Array(s).fill(true);
    const base = new Array(s);
    for (let i = 0; i < s; i++) {
        base[i] = i === 0 || Math.floor((i * e) / s) !== Math.floor(((i - 1) * e) / s);
    }
    const r = ((Math.round(rot || 0) % s) + s) % s;
    if (!r) return base;
    const out = new Array(s);
    for (let i = 0; i < s; i++) out[i] = base[(i - r + s) % s];
    return out;
}

