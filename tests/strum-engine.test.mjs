import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    STRUM_DIRS, STRUM_MOVES, STRUM_CURVES, STRUM_RAMPS, STRUM_SPREADS,
    stackChordNotes, orderStrumNotes, curveOffset, rampFactor
} from '../src/chords.mjs';
import { loadBloom } from './harness.mjs';

test('pure strum direction modes order notes correctly', () => {
    const c = [60, 64, 67, 71];
    assert.deepEqual(orderStrumNotes(c, 0, 0, 1, false), [60, 64, 67, 71], 'UP');
    assert.deepEqual(orderStrumNotes(c, 1, 0, 1, false), [71, 67, 64, 60], 'DOWN');
    assert.deepEqual(orderStrumNotes(c, 2, 0, 1, false), [60, 64, 67, 71], 'ALT up');
    assert.deepEqual(orderStrumNotes(c, 2, 0, 1, true), [71, 67, 64, 60], 'ALT down');
    assert.deepEqual(orderStrumNotes(c, 3, 0, 1, false), [60, 64, 67, 71, 67, 64, 60], 'UP-DN');
    assert.deepEqual(orderStrumNotes(c, 4, 0, 1, false), [71, 67, 64, 60, 64, 67, 71], 'DN-UP');
    assert.deepEqual(orderStrumNotes(c, 5, 0, 1, false), [64, 67, 60, 71], 'IN-OUT');
    assert.deepEqual(orderStrumNotes(c, 6, 0, 1, false), [60, 71, 64, 67], 'OUT-IN');
    assert.deepEqual(orderStrumNotes(c, 7, 0, 1, false), [60, 64, 71, 67], 'PAIRS');

    // Deterministic seeded shuffle: repeatable for the same seed, differs across seeds
    const s1a = orderStrumNotes(c, 8, 0, 7, false);
    const s1b = orderStrumNotes(c, 8, 0, 7, false);
    assert.deepEqual(s1a, s1b, 'seeded shuffle is deterministic');
    assert.deepEqual([...s1a].sort((a, b) => a - b), c, 'shuffle preserves all chord notes');
    assert.deepEqual(orderStrumNotes(c, 9, 0, 1, false), [60, 64, 67, 71], 'SPLIT');
    assert.equal(STRUM_DIRS.length, 11);
});

test('movement modes support normal, round-trip, and sliding-window', () => {
    const c = [60, 64, 67, 71];
    assert.deepEqual(orderStrumNotes(c, 0, 1, 1, false), [60, 64, 67, 71, 67, 64], 'ROUND');
    assert.deepEqual(orderStrumNotes(c, 0, 2, 1, false), [60, 64, 67, 64, 67, 71], 'WINDOW');
    assert.equal(STRUM_MOVES.length, 3);
});

test('chord stacking builds 3, 4, and 5 octave stack and harp voicings', () => {
    const c = [48, 52, 55];
    assert.equal(stackChordNotes(c, 0).length, 3, 'CLOSE');
    assert.equal(stackChordNotes(c, 3).length, 6, 'STACK 2');
    assert.equal(stackChordNotes(c, 4).length, 9, 'STACK 3');
    assert.equal(stackChordNotes(c, 5).length, 12, 'STACK 4');
    assert.equal(stackChordNotes(c, 6).length, 15, 'STACK 5');
    const h3 = stackChordNotes(c, 7);
    const h4 = stackChordNotes(c, 8);
    const h5 = stackChordNotes(c, 9);
    assert.equal(h3[0], 48, 'HARP 3 anchors bass');
    assert.ok(h3[h3.length - 1] >= 72 && h3[h3.length - 1] < 84, 'HARP 3 spans 3 octaves: ' + h3[h3.length - 1]);
    assert.ok(h4[h4.length - 1] >= 84 && h4[h4.length - 1] < 96, 'HARP 4 spans 4 octaves: ' + h4[h4.length - 1]);
    assert.ok(h5[h5.length - 1] >= 96 && h5[h5.length - 1] < 108, 'HARP 5 spans 5 octaves: ' + h5[h5.length - 1]);
    assert.equal(STRUM_SPREADS.length, 11);
    assert.equal(STRUM_SPREADS[STRUM_SPREADS.length - 1], 'RANDOM');
});

test('curveOffset and rampFactor shape timing and velocity across a strum', () => {
    assert.ok(curveOffset(1, 3, 100, 1) < curveOffset(1, 3, 100, 0), 'ACCEL lags mid note');
    assert.ok(curveOffset(1, 3, 100, 2) > curveOffset(1, 3, 100, 0), 'DECEL rushes mid note');
    assert.equal(curveOffset(1, 3, 100, 3), 50, 'S-CURVE hits midpoint evenly');
    assert.ok(rampFactor(0, 4, 1) < rampFactor(3, 4, 1), 'UP ramp crescendos');
    assert.ok(rampFactor(0, 4, 2) > rampFactor(3, 4, 2), 'DOWN ramp fades');
    assert.ok(rampFactor(1, 3, 3) > rampFactor(0, 3, 3), 'ARCH peaks in center');
    assert.ok(rampFactor(1, 3, 4) < rampFactor(0, 3, 4), 'VALLEY dips in center');
    assert.equal(STRUM_CURVES.length, 15);
    assert.equal(STRUM_CURVES[STRUM_CURVES.length - 1], 'RANDOM');
    assert.equal(STRUM_RAMPS.length, 16);
    assert.equal(STRUM_RAMPS[STRUM_RAMPS.length - 1], 'RANDOM');

    // Every non-random velocity ramp stays within safe dynamic bounds [0.45, 1.0]
    for (let r = 0; r < STRUM_RAMPS.length - 1; r++) {
        for (const n of [3, 5, 9, 15]) {
            for (let i = 0; i < n; i++) {
                const f = rampFactor(i, n, r);
                assert.ok(f >= 0.45 - 1e-6 && f <= 1.0 + 1e-6, `${STRUM_RAMPS[r]} out of bounds: ${f}`);
            }
        }
    }
    assert.ok(rampFactor(0, 5, 5) > rampFactor(4, 5, 5), 'BOUNCE ramp fades energy');
    assert.ok(rampFactor(0, 5, 6) < rampFactor(4, 5, 6), 'SKIP ramp builds energy');
    assert.ok(rampFactor(1, 5, 7) > rampFactor(3, 5, 7), 'WAVE ramp swells high then low');

    // Every non-random curve starts at 0, ends at spanMs, and stays monotonic for any chord size
    for (let c = 0; c < STRUM_CURVES.length - 1; c++) {
        for (const n of [3, 5, 9, 15]) {
            const pts = Array.from({ length: n }, (_, i) => curveOffset(i, n, 1000, c));
            assert.ok(Math.abs(pts[0]) < 1e-6, `${STRUM_CURVES[c]} starts at 0`);
            assert.ok(Math.abs(pts[n - 1] - 1000) < 1e-6, `${STRUM_CURVES[c]} ends at spanMs`);
            for (let i = 1; i < n; i++) {
                assert.ok(pts[i] >= pts[i - 1] - 1e-6, `${STRUM_CURVES[c]} (n=${n}) monotonic at ${i}: ${pts[i - 1]} -> ${pts[i]}`);
            }
        }
    }
    // Check physical character: BOUNCE compresses gaps, SKIP expands gaps, CASCADE lags harder than ACCEL
    const b = [0, 1, 2, 3, 4].map(i => curveOffset(i, 5, 100, 4));
    assert.ok((b[1] - b[0]) > (b[4] - b[3]), 'BOUNCE shrinks gaps like a bouncing ball');
    const sk = [0, 1, 2, 3, 4].map(i => curveOffset(i, 5, 100, 5));
    assert.ok((sk[1] - sk[0]) < (sk[4] - sk[3]), 'SKIP widens gaps');
    assert.ok(curveOffset(1, 5, 100, 9) < curveOffset(1, 5, 100, 1), 'CASCADE lags steeper than ACCEL');
});

test('velocity ramp shapes note velocities in live STRUM mode', async () => {
    const bloom = await loadBloom({ settings: { mode: 1, strumMs: 15, bass: false, sound: 0, strumRamp: 1, feel: 0 } });
    const { b } = bloom;
    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(100);
    const vels = b.midi.filter(m => m.on && m.note >= 48).map(m => m.vel);
    assert.ok(vels.length >= 3);
    assert.ok(vels[vels.length - 1] > vels[0], 'UP ramp increases velocity: ' + vels);
    bloom.pad(0, 0, false);
    await bloom.run(80);
    assert.deepEqual(bloom.hanging(), []);
});

test('RANDOM direction, curve, ramp, and stacking trigger varied notes without hanging', async () => {
    const bloom = await loadBloom({ settings: { mode: 1, strumMs: 12, bass: false, sound: 0, strumDir: STRUM_DIRS.length - 1, strumCurve: STRUM_CURVES.length - 1, strumRamp: STRUM_RAMPS.length - 1, spread: STRUM_SPREADS.length - 1, feel: 8 } });
    const { b } = bloom;
    const runs = [];
    for (let i = 0; i < 4; i++) {
        b.midi.length = 0;
        bloom.pad(0, 0, true, 100);
        await bloom.run(180);
        runs.push(b.midi.filter(m => m.on && m.note >= 48).map(m => `${m.note}:${m.vel}`).join(','));
        bloom.pad(0, 0, false);
        await bloom.run(60);
    }
    assert.ok(new Set(runs).size >= 2, 'random modes vary consecutive hits');
    assert.deepEqual(bloom.hanging(), []);
});

test('SPLIT direction anchors bass first then rolls upper notes', async () => {
    const bloom = await loadBloom({ settings: { mode: 1, strumMs: 20, bass: false, sound: 0, strumDir: 9, feel: 0 } });
    const { b } = bloom;
    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(120);
    const ons = b.midi.filter(m => m.on && m.note >= 48);
    assert.ok(ons.length >= 3);
    assert.equal(ons[0].note, Math.min(...ons.map(m => m.note)), 'lowest note lands first');
    assert.ok(ons[1].t - ons[0].t >= 18, 'gap between bass anchor and rolled upper notes: ' + (ons[1].t - ons[0].t));
    bloom.pad(0, 0, false);
    await bloom.run(80);
    assert.deepEqual(bloom.hanging(), []);
});

test('rate divisions from 2 BAR to 1/32T play faster and release cleanly', async () => {
    const countHits = async (rate) => {
        const bloom = await loadBloom({ tempo: 120, settings: { arpUnified: true, strum2Removed: true, mode: 4, rate, bass: false, sound: 0, feel: 0 } });
        const { b } = bloom;
        const rates = globalThis.__bloomStrum.options.rates;
        assert.deepEqual(rates, ['2 BAR', '1 BAR', '1/2', '1/4', '1/4T', '1/8', '1/8T', '1/16', '1/16T', '1/32', '1/32T']);
        b.midi.length = 0;
        bloom.pad(0, 0, true, 100);
        await bloom.run(520);
        const hits = b.midi.filter(m => m.on && m.note >= 48).length;
        bloom.pad(0, 0, false);
        await bloom.run(80);
        assert.deepEqual(bloom.hanging(), [], `rate ${rates[rate]} leaves no hanging notes`);
        return hits;
    };

    const hits16 = await countHits(7);
    const hits16T = await countHits(8);
    const hits32 = await countHits(9);
    const hits32T = await countHits(10);
    assert.ok(hits16T > hits16, `1/16T (${hits16T}) triggers faster than 1/16 (${hits16})`);
    assert.ok(hits32 > hits16T, `1/32 (${hits32}) triggers faster than 1/16T (${hits16T})`);
    assert.ok(hits32T > hits32, `1/32T (${hits32T}) triggers faster than 1/32 (${hits32})`);
});

test('SYNC STRUM spans exactly one tempo-synced rate step and honors curves', async () => {
    // At 120 BPM, 1/4 (rate 3) = 500ms, 1/4T (rate 4) = 333ms, 1/8 (rate 5) = 250ms, 1 BAR (rate 1) = 2000ms
    const measure = async (tempo, rate, strumCurve, waitMs) => {
        const bloom = await loadBloom({ tempo, settings: { arpUnified: true, strum2Removed: true, mode: 5, rate, strumCurve, bass: false, sound: 0, feel: 0, spread: 0 } });
        const { b } = bloom;
        b.midi.length = 0;
        bloom.pad(0, 0, true, 100);
        await bloom.run(waitMs);
        const ons = b.midi.filter(m => m.on && m.note >= 48);
        bloom.pad(0, 0, false);
        await bloom.run(80);
        assert.deepEqual(bloom.hanging(), []);
        return ons.map(m => m.t - ons[0].t);
    };

    const qLin = await measure(120, 3, 0, 600);    // 1/4 LINEAR  -> ~500ms
    const qtLin = await measure(120, 4, 0, 420);   // 1/4T LINEAR -> ~333ms
    const eLin = await measure(120, 5, 0, 350);    // 1/8 LINEAR  -> ~250ms
    const barLin = await measure(480, 1, 0, 620);  // 1 BAR @480  -> ~500ms
    const qAcc = await measure(120, 3, 1, 600);    // 1/4 ACCEL   -> mid note delayed relative to LINEAR
    assert.ok(qLin.length >= 3 && qtLin.length >= 3 && eLin.length >= 3 && barLin.length >= 3 && qAcc.length >= 3);
    const span = arr => arr[arr.length - 1];
    assert.ok(span(qLin) >= 450 && span(qLin) <= 550, `1/4 SYNC STRUM span ≈ 500ms, got ${span(qLin)}`);
    assert.ok(span(qtLin) >= 290 && span(qtLin) <= 380, `1/4T SYNC STRUM span ≈ 333ms, got ${span(qtLin)}`);
    assert.ok(span(eLin) >= 210 && span(eLin) <= 290, `1/8 SYNC STRUM span ≈ 250ms, got ${span(eLin)}`);
    assert.ok(span(barLin) >= 450 && span(barLin) <= 550, `1 BAR @480 SYNC STRUM span ≈ 500ms, got ${span(barLin)}`);
    assert.ok(qAcc[1] < qLin[1], `ACCEL curve bends timing (${qAcc[1]} < ${qLin[1]})`);

    // Holding a pad in SYNC STRUM plays a single strum without repeating
    const bloom = await loadBloom({ tempo: 240, settings: { arpUnified: true, strum2Removed: true, mode: 5, rate: 3, strumCurve: 0, bass: false, sound: 0, feel: 0, spread: 0 } });
    const { b } = bloom;
    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(820);
    const chordOns = b.midi.filter(m => m.on && m.note >= 48);
    assert.equal(chordOns.length, 3, `SYNC STRUM plays once while held (got ${chordOns.length} notes)`);
    bloom.pad(0, 0, false);
    await bloom.run(80);
    assert.deepEqual(bloom.hanging(), [], 'no hanging notes after releasing SYNC STRUM');
});


