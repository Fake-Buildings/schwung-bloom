import { test } from 'node:test';
import assert from 'node:assert/strict';
import { euclidPattern, EUCL_TIMINGS } from '../src/chords.mjs';
import { loadBloom, CC } from './harness.mjs';

const KNOB = k => CC.KNOB1 + k - 1;
const CC_MUTE = 88, CC_SAMPLE = 118;
const onsOf = b => b.midi.filter(m => m.on && m.note >= 48);

test('euclidPattern generates classic Euclidean rhythms and rotations', () => {
    const tresillo = euclidPattern(8, 3, 0).map(Number).join('');
    assert.equal(tresillo, '10010010', 'E(3,8) = tresillo');
    const cinquillo = euclidPattern(8, 5, 0).map(Number).join('');
    assert.equal(cinquillo, '10101101', 'E(5,8) = cinquillo');
    const rot1 = euclidPattern(8, 3, 1).map(Number).join('');
    assert.equal(rot1, '01001001', 'rotation right by 1');
    assert.deepEqual(euclidPattern(8, 0, 0), new Array(8).fill(false), '0 events = muted');
    assert.deepEqual(euclidPattern(4, 4, 0), [true, true, true, true], 'full events');
    assert.ok(EUCL_TIMINGS.length >= 5);
});

test('EUCL RHYTHM and EUCL METER trigger multi-lane notes and release cleanly', async () => {
    const bloom = await loadBloom({ tempo: 240, settings: { arpUnified: true, strum2Removed: true, mode: 6, rate: 7, bass: false, sound: 0, prob: 100 } });
    const { b } = bloom;

    // Hold C major in EUCL RHYTHM (mode 7)
    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(450);
    bloom.pad(0, 0, false);
    await bloom.run(60);
    assert.ok(onsOf(b).length >= 4, 'EUCL RHYTHM played multiple pulses');
    assert.deepEqual(bloom.hanging(), [], 'no hanging notes in EUCL RHYTHM');

    // Switch to EUCL METER (mode 8)
    bloom.turn(KNOB(1), 4);
    await bloom.run(50);
    assert.match(bloom.text(), /EUCL METER/);
    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(450);
    bloom.pad(0, 0, false);
    await bloom.run(60);
    assert.ok(onsOf(b).length >= 4, 'EUCL METER played multiple pulses');
    assert.deepEqual(bloom.hanging(), [], 'no hanging notes in EUCL METER');
});

test('Mute and Sample knobs edit Euclidean Steps, Events, Rotate, and Timing live', async () => {
    const bloom = await loadBloom({ tempo: 240, settings: { arpUnified: true, strum2Removed: true, mode: 7, rate: 7, bass: false, sound: 0, prob: 100 } });
    const { b } = bloom;

    // Mute knob 1 (L1 Steps) down, knob 5 (L1 Events) down to OFF
    bloom.button(CC_MUTE);
    bloom.turn(KNOB(1), -4); // 8 -> 6
    await bloom.run(40);
    assert.ok(b.spoken.some(s => /L1 STEPS, 6 ST/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.turn(KNOB(5), -20); // -> 0 (OFF)
    await bloom.run(40);
    assert.ok(b.spoken.some(s => /L1 EVENTS, OFF/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.button(CC_MUTE);

    // Sample knob 1 (L1 Rotate), knob 5 (L1 Timing)
    bloom.button(CC_SAMPLE);
    bloom.turn(KNOB(1), 2);
    await bloom.run(40);
    assert.ok(b.spoken.some(s => /L1 ROTATE, ROT 1/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.turn(KNOB(5), 2);
    await bloom.run(40);
    assert.ok(b.spoken.some(s => /L1 TIMING, 3\/2X/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.button(CC_SAMPLE);
});

test('Probability (Shift + Knob 7) at 0% silences modes and at 50% keeps chord anchor', async () => {
    const bloom = await loadBloom({ tempo: 240, settings: { mode: 0, bass: false, sound: 0, prob: 0 } });
    const { b } = bloom;

    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(60);
    bloom.pad(0, 0, false);
    await bloom.run(40);
    assert.equal(onsOf(b).length, 0, 'CHORD mode is silent at 0% probability');

    // Raise probability to 50% via Shift + Knob 7 (20 detents = 10 steps * 5% = 50%)
    bloom.button(CC.SHIFT);
    bloom.turn(KNOB(7), 20);
    bloom.button(CC.SHIFT);
    await bloom.run(40);
    assert.ok(b.spoken.some(s => /PROBABILITY, 50%/.test(s)), b.spoken.slice(-2).join(' / '));

    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(60);
    bloom.pad(0, 0, false);
    await bloom.run(40);
    assert.ok(onsOf(b).length >= 1, 'anchor note still plays when prob > 0');
});
