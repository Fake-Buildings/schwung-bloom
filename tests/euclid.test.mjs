import { test } from 'node:test';
import assert from 'node:assert/strict';
import { euclidPattern, EUCL_TIMINGS, EUCL_NOTE_MODES, DEFAULT_EUCL_LANES } from '../src/chords.mjs';
import { loadBloom, CC } from './harness.mjs';

const KNOB = k => CC.KNOB1 + k - 1;
const CC_SAMPLE = 118;
const STEP_LED = s => 16 + s;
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
    assert.equal(DEFAULT_EUCL_LANES.length, 8, '8 Euclidean lanes by default');
    assert.equal(EUCL_NOTE_MODES.length, 21, '21 Euclidean note modes');
    for (let i = 0; i < 4; i++) assert.ok(DEFAULT_EUCL_LANES[i].events > 0, `lane ${i + 1} active`);
    for (let i = 4; i < 8; i++) assert.equal(DEFAULT_EUCL_LANES[i].events, 0, `lane ${i + 1} defaults to 0 events`);
});

test('EUCL RHYTHM and EUCL METER trigger multi-lane notes and release cleanly', async () => {
    const bloom = await loadBloom({ tempo: 240, settings: { arpUnified: true, strum2Removed: true, mode: 6, rate: 7, bass: false, sound: 0, prob: 100 } });
    const { b } = bloom;

    // Hold C major in EUCL RHYTHM (mode 6)
    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(450);
    bloom.pad(0, 0, false);
    await bloom.run(60);
    assert.ok(onsOf(b).length >= 4, 'EUCL RHYTHM played multiple pulses');
    assert.deepEqual(bloom.hanging(), [], 'no hanging notes in EUCL RHYTHM');

    // Switch to EUCL METER (mode 7)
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

test('Sample layer edits all 8 Euclidean lane parameters and shows odd-step lane LEDs', async () => {
    const bloom = await loadBloom({ tempo: 240, settings: { arpUnified: true, strum2Removed: true, mode: 7, rate: 7, bass: false, sound: 0, prob: 100 } });
    const { b } = bloom;

    // Save a chord to Step 1 so we can verify chord snapshot LEDs return when Sample turns off
    bloom.pad(0, 0, true, 100); await bloom.run(20); bloom.pad(0, 0, false);
    bloom.button(CC.SHIFT);
    bloom.step(0); bloom.step(0, false);
    bloom.button(CC.SHIFT);
    await bloom.run(120);

    // Engage Sample: odd buttons 1,3,5,7 (steps 0,2,4,6) active red, 9,11,13,15 (steps 8,10,12,14) empty white, even off
    bloom.button(CC_SAMPLE);
    const seenL1 = new Set();
    for (let i = 0; i < 6; i++) {
        await bloom.run(80);
        seenL1.add(b.leds.get(STEP_LED(0)));
    }
    assert.ok(seenL1.has(127) && seenL1.has(0), `selected active lane 1 blinks red/off (saw ${[...seenL1]})`);
    for (const s of [2, 4, 6]) assert.equal(b.leds.get(STEP_LED(s)), 127, `unselected active step ${s + 1} is red`);
    for (const s of [8, 10, 12, 14]) assert.equal(b.leds.get(STEP_LED(s)), 120, `unselected empty step ${s + 1} is white`);
    for (const s of [1, 3, 5, 7, 9, 11, 13, 15]) assert.equal(b.leds.get(STEP_LED(s)), 0, `even step ${s + 1} is off`);

    // Edit all 8 knobs on Lane 1
    bloom.turn(KNOB(1), -4); // STEPS 8 -> 6
    await bloom.run(30);
    assert.ok(b.spoken.some(s => /L1 STEPS, 6 ST/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.turn(KNOB(2), -20); // EVENTS -> OFF
    await bloom.run(30);
    assert.ok(b.spoken.some(s => /L1 EVENTS, OFF/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.turn(KNOB(3), 2); // ROTATE -> 1
    await bloom.run(30);
    assert.ok(b.spoken.some(s => /L1 ROTATE, ROT 1/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.turn(KNOB(4), 2); // TIMING -> 3/2X
    await bloom.run(30);
    assert.ok(b.spoken.some(s => /L1 TIMING, 3\/2X/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.turn(KNOB(5), 2); // DIRECTION -> DOWN
    await bloom.run(30);
    assert.ok(b.spoken.some(s => /L1 DIRECTION, DOWN/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.turn(KNOB(6), 2); // NOTE MODE -> VOICE -1 OCT
    await bloom.run(30);
    assert.ok(b.spoken.some(s => /L1 NOTE MODE, VOICE -1 OCT/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.turn(KNOB(7), -4); // PROBABILITY -> 90%
    await bloom.run(30);
    assert.ok(b.spoken.some(s => /L1 PROBABILITY, 90%/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.turn(KNOB(8), 2); // SWING -> 55%
    await bloom.run(30);
    assert.ok(b.spoken.some(s => /L1 SWING, 55%/.test(s)), b.spoken.slice(-2).join(' / '));

    // Even step button is ignored; odd step button 9 (index 8) selects Lane 5 (empty)
    bloom.step(1); bloom.step(1, false);
    await bloom.run(40);
    assert.match(bloom.text(), /SAMPLE: LANE 1/, 'even step button ignored');

    bloom.step(8); bloom.step(8, false);
    await bloom.run(40);
    assert.match(bloom.text(), /SAMPLE: LANE 5/);
    assert.match(bloom.text(), /EMPTY \(OFF\)/);
    // Turning events up activates Lane 5 (changes status to ACTIVE and LED turns red)
    bloom.turn(KNOB(2), 4);
    await bloom.run(40);
    assert.match(bloom.text(), /ACTIVE \(2\/8\)/);

    const seenL5 = new Set();
    for (let i = 0; i < 6; i++) {
        await bloom.run(80);
        seenL5.add(b.leds.get(STEP_LED(8)));
    }
    assert.ok(seenL5.has(127) && seenL5.has(0), `newly active lane 5 blinks red/off (saw ${[...seenL5]})`);

    // Turn Sample off -> step buttons return to chord snapshots (Step 1 lit, Step 9 off)
    bloom.button(CC_SAMPLE);
    await bloom.run(140);
    assert.ok(b.leds.get(STEP_LED(0)) !== 0 && b.leds.get(STEP_LED(0)) !== 127, 'Step 1 returns to saved chord LED');
    assert.equal(b.leds.get(STEP_LED(8)), 0, 'empty Step 9 turns off outside Sample mode');
});

test('conflicting global knobs are unmapped in Euclidean modes and stay active elsewhere', async () => {
    const bloom = await loadBloom({ tempo: 240, settings: { arpUnified: true, strum2Removed: true, mode: 6, rate: 7, bass: false, sound: 0 } });
    const { b } = bloom;

    // Unshifted in EUCL RHYTHM: Knob 3 (DIR) is off/unmapped
    await bloom.run(140);
    assert.equal(b.buttons.get(KNOB(3)), 0, 'unshifted DIR knob off in EUCL RHYTHM');
    b.spoken.length = 0;
    bloom.turn(KNOB(3), 4);
    await bloom.run(40);
    assert.equal(b.spoken.length, 0, 'DIR ignored in EUCL RHYTHM');

    // Shift in EUCL RHYTHM: Knobs 2 (SWING), 6 (MOV), 7 (PROB) are off/unmapped
    bloom.button(CC.SHIFT);
    await bloom.run(140);
    assert.equal(b.buttons.get(KNOB(2)), 0, 'Shift SWING off in EUCL RHYTHM');
    assert.equal(b.buttons.get(KNOB(6)), 0, 'Shift MOV off in EUCL RHYTHM');
    assert.equal(b.buttons.get(KNOB(7)), 0, 'Shift PROB off in EUCL RHYTHM');
    bloom.button(CC.SHIFT);

    // Switch to CHORD (mode 0): all 4 conflicting globals return to active
    bloom.turn(KNOB(1), -24);
    await bloom.run(140);
    assert.equal(b.buttons.get(KNOB(3)), 120, 'DIR active in CHORD');
    bloom.button(CC.SHIFT);
    await bloom.run(140);
    assert.equal(b.buttons.get(KNOB(2)), 127, 'SWING active in CHORD');
    assert.equal(b.buttons.get(KNOB(6)), 127, 'MOV active in CHORD');
    assert.equal(b.buttons.get(KNOB(7)), 127, 'PROB active in CHORD');
    bloom.button(CC.SHIFT);
});

test('per-lane prob 0% silences only that lane and FULL CHORD triggers simultaneous notes', async () => {
    const bloom = await loadBloom({ tempo: 240, settings: { arpUnified: true, strum2Removed: true, mode: 6, rate: 7, bass: false, sound: 0, prob: 100 } });
    const { b } = bloom;

    // Mute lanes 2-4 via Sample events=0, set Lane 1 to FULL CHORD (index 14) and prob=0%
    bloom.button(CC_SAMPLE);
    for (const s of [2, 4, 6]) {
        bloom.step(s); bloom.step(s, false);
        bloom.turn(KNOB(2), -40);
    }
    bloom.step(0); bloom.step(0, false);
    bloom.turn(KNOB(6), 14 * 2); // -> FULL CHORD
    bloom.turn(KNOB(7), -40); // -> 0%
    bloom.button(CC_SAMPLE);
    await bloom.run(40);

    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(220);
    bloom.pad(0, 0, false);
    await bloom.run(60);
    assert.equal(onsOf(b).length, 0, 'lane 1 at prob 0% produces no notes');

    // Raise Lane 1 prob to 100%: FULL CHORD hits multiple simultaneous notes and releases cleanly
    bloom.button(CC_SAMPLE);
    bloom.turn(KNOB(7), 40); // -> 100%
    bloom.button(CC_SAMPLE);
    await bloom.run(40);

    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(200);
    const firstT = onsOf(b)[0]?.t;
    const simultaneous = onsOf(b).filter(m => m.t === firstT);
    assert.ok(simultaneous.length >= 3, `FULL CHORD played >=3 simultaneous notes (got ${simultaneous.length})`);
    bloom.pad(0, 0, false);
    await bloom.run(60);
    assert.deepEqual(bloom.hanging(), [], 'no hanging notes after FULL CHORD');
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
