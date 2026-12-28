import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const CC_MUTE = 88, CC_SAMPLE = 118;
const KNOB = k => CC.KNOB1 + k - 1;
const onsOf = b => b.midi.filter(m => m.on && m.note >= 48);

test('each play mode remembers its own knob settings independently', async () => {
    const bloom = await loadBloom({
        tempo: 240,
        settings: { arpUnified: true, strum2Removed: true, mode: 7, rate: 7, prob: 100, bass: false, sound: 0 }
    });
    const { b } = bloom;

    // In EUCL METER (mode 7), global Shift Knob 7 (PROB) is unmapped; edit L1 via Sample
    assert.equal(globalThis.__bloomStrum.get().mode, 7);
    assert.equal(globalThis.__bloomStrum.get().rate, 7);

    b.spoken.length = 0;
    bloom.button(CC.SHIFT);
    bloom.turn(KNOB(7), -12);
    bloom.button(CC.MENU); await bloom.run(350);
    assert.doesNotMatch(bloom.text(), /PROB /, 'global PROB is unmapped in EUCL METER');
    bloom.button(CC.MENU, false);
    bloom.button(CC.SHIFT);
    assert.equal(b.spoken.length, 0, 'unmapped global PROB stays silent in EUCL METER');

    bloom.button(CC_SAMPLE);
    bloom.turn(KNOB(1), -4); // L1 steps 8 -> 6
    bloom.turn(KNOB(2), -2); // L1 events 3 -> 2
    bloom.turn(KNOB(7), -12); // L1 prob 100% -> 70%
    bloom.button(CC_SAMPLE);
    await bloom.run(40);

    // Switch down 2 modes: 7 (EUCL METER) -> 5 (SYNC STRUM)
    bloom.turn(KNOB(1), -8);
    await bloom.run(40);
    assert.equal(globalThis.__bloomStrum.get().mode, 5);

    // In SYNC STRUM, change rate to 1/8 (5) and global prob to 80%
    bloom.turn(KNOB(2), -8); // 7 -> 5 (1/8)
    await bloom.run(40);
    assert.equal(globalThis.__bloomStrum.get().rate, 5);

    bloom.button(CC.SHIFT);
    bloom.turn(KNOB(7), -8); // 100% -> 80%
    bloom.button(CC.SHIFT);
    await bloom.run(40);
    assert.ok(b.spoken.some(s => /PROBABILITY, 80%/.test(s)), b.spoken.slice(-2).join(' / '));

    // Switch back to EUCL METER (7): rate=1/16 (7), L1 steps=6, L1 events=2, L1 prob=70%!
    bloom.turn(KNOB(1), 8);
    await bloom.run(40);
    assert.equal(globalThis.__bloomStrum.get().mode, 7);
    assert.equal(globalThis.__bloomStrum.get().rate, 7, 'EUCL METER kept rate 1/16');

    bloom.button(CC_SAMPLE);
    await bloom.run(40);
    assert.match(bloom.text(), /SAMPLE: LANE 1/);
    assert.match(bloom.text(), /STP 6/, 'EUCL METER kept L1 steps 6');
    assert.match(bloom.text(), /EV 2\/6/, 'EUCL METER kept L1 events 2');
    assert.match(bloom.text(), /PRB 70%/, 'EUCL METER kept L1 prob 70%');
    bloom.button(CC_SAMPLE);

    // Switch back to SYNC STRUM (5): still rate=1/8 (5) and global PROB 80%!
    bloom.turn(KNOB(1), -8);
    await bloom.run(40);
    assert.equal(globalThis.__bloomStrum.get().mode, 5);
    assert.equal(globalThis.__bloomStrum.get().rate, 5, 'SYNC STRUM kept rate 1/8');
    bloom.button(CC.SHIFT);
    bloom.button(CC.MENU); await bloom.run(350);
    assert.match(bloom.text(), /PROB 80%/, 'SYNC STRUM kept global probability 80%');
    bloom.button(CC.MENU, false);
    bloom.button(CC.SHIFT);
});

test('Shift + Step saves full playback snapshot that survives global edits', async () => {
    const bloom = await loadBloom({
        tempo: 240,
        settings: { arpUnified: true, strum2Removed: true, mode: 6, rate: 7, prob: 100, bass: false, sound: 0 }
    });
    const { b } = bloom;

    // Customize Euclidean Lane 1 via Sample while in EUCL RHYTHM (mode 6)
    bloom.button(CC_SAMPLE);
    bloom.turn(KNOB(1), -4); // L1 steps -> 6
    bloom.turn(KNOB(2), -2); // L1 events -> 2
    bloom.button(CC_SAMPLE);
    await bloom.run(40);

    // Play Dm (row 1, col 1) and save snapshot to Step 1
    bloom.pad(1, 1, true, 96);
    await bloom.run(40);
    bloom.pad(1, 1, false);
    bloom.button(CC.SHIFT);
    bloom.step(0); bloom.step(0, false);
    bloom.button(CC.SHIFT);
    await bloom.run(1600);

    // Verify saved step JSON holds the complete playback snapshot
    const savedSet = JSON.parse(Object.entries(b.files).find(([k]) => k.includes('/set-'))[1]);
    const step0 = savedSet.mems[0];
    assert.equal(step0.mode, 6, 'saved EUCL RHYTHM mode');
    assert.equal(step0.rate, 7, 'saved 1/16 rate');
    assert.equal(step0.prob, 100, 'saved probability');
    assert.equal(step0.eucl[0].steps, 6, 'saved L1 steps');
    assert.equal(step0.eucl[0].events, 2, 'saved L1 events');
    assert.equal(step0.bassOn, false, 'saved bassOn');

    // Now radically alter global settings: switch to CHORD (0), prob=0%
    bloom.turn(KNOB(1), -24); // down to mode 0 (CHORD)
    await bloom.run(40);
    assert.equal(globalThis.__bloomStrum.get().mode, 0);

    bloom.button(CC.SHIFT);
    bloom.turn(KNOB(7), -40); // prob -> 0%
    bloom.button(CC.SHIFT);
    await bloom.run(40);

    // Step 1 STILL displays & plays its saved EUCL RHYTHM snapshot (not silenced by global prob=0%)
    b.midi.length = 0;
    bloom.step(0);
    await bloom.run(380);
    assert.match(bloom.text(), /E-RHYT/, 'held step shows saved EUCL RHYTHM mode');
    assert.match(bloom.text(), /1\/16C/, 'held step shows saved 1/16C speed');
    assert.ok(onsOf(b).length >= 3, `saved Euclidean step still played multiple notes despite global prob=0% (got ${onsOf(b).length})`);
    bloom.step(0, false);
    await bloom.run(60);
    assert.deepEqual(bloom.hanging(), [], 'no hanging notes after releasing snapshot step');
});

test('holding a step exposes all 5 knob layers with matching LEDs and edits only that step', async () => {
    const CC_COPY = 60;
    const bloom = await loadBloom({
        tempo: 240,
        settings: { arpUnified: true, strum2Removed: true, mode: 6, rate: 7, prob: 100, bass: false, sound: 0 }
    });
    const { b } = bloom;

    // Save C major snapshot to Step 1
    bloom.pad(0, 0, true, 100);
    await bloom.run(30);
    bloom.pad(0, 0, false);
    bloom.button(CC.SHIFT);
    bloom.step(0); bloom.step(0, false);
    bloom.button(CC.SHIFT);
    await bloom.run(50);

    // Hold Step 1: unshifted shows normal 8 knobs (with DIR unmapped in Euclidean) and white LEDs
    bloom.step(0);
    await bloom.run(120);
    assert.match(bloom.text(), /STEP 1  C/);
    assert.match(bloom.text(), /E-RHYT/);
    assert.match(bloom.text(), /1\/16C/);
    assert.equal(b.buttons.get(CC.KNOB1), 120, 'unshifted held step knob LED is white');
    assert.equal(b.buttons.get(CC.KNOB1 + 2), 0, 'unshifted DIR knob is unmapped/off in Euclidean');

    // Toggle Shift while holding Step 1: red LEDs, SWING/MOV/PROB off, edits ONLY Step 1 SEED (#1 -> #3)
    bloom.button(CC.SHIFT);
    await bloom.run(120);
    assert.match(bloom.text(), /STEP 1: SHIFT/);
    assert.match(bloom.text(), /SEED #1/);
    assert.doesNotMatch(bloom.text(), /PROB /);
    assert.equal(b.buttons.get(CC.KNOB1), 127, 'Shift held step knob LED is red');
    assert.equal(b.buttons.get(CC.KNOB1 + 1), 0, 'Shift SWING is unmapped/off in Euclidean');
    assert.equal(b.buttons.get(CC.KNOB1 + 5), 0, 'Shift MOV is unmapped/off in Euclidean');
    assert.equal(b.buttons.get(CC.KNOB1 + 6), 0, 'Shift PROB is unmapped/off in Euclidean');
    assert.equal(b.buttons.get(CC.KNOB1 + 7), 0, 'Shift unassigned knob 8 is off');
    bloom.turn(KNOB(3), 2); // Step 1 seed -> #3
    await bloom.run(40);
    assert.match(bloom.text(), /SEED #3/);

    // Toggle Copy while holding Step 1: orange LEDs, toggle Loop Chord ON
    bloom.button(CC_COPY);
    await bloom.run(120);
    assert.match(bloom.text(), /STEP 1: COPY/);
    assert.equal(b.buttons.get(CC.KNOB1), 5, 'Copy held step knob LED is orange');
    assert.equal(b.buttons.get(CC.KNOB1 + 3), 0, 'Copy unassigned knob 4 is off');
    bloom.turn(KNOB(1), 4);
    await bloom.run(40);
    assert.match(bloom.text(), /LOOP ON/);

    // Toggle Mute while holding Step 1: Mute button yellow, all 8 knob LEDs off (unassigned)
    bloom.button(CC_MUTE);
    await bloom.run(120);
    assert.match(bloom.text(), /STEP 1: MUTE/);
    assert.equal(b.buttons.get(CC_MUTE), 4, 'Mute button lit yellow');
    assert.equal(b.buttons.get(CC.KNOB1), 0, 'Mute unassigned knob LED is off');

    // Toggle Sample while holding Step 1: green LEDs, edit Lane 1 steps/rot/prob
    bloom.button(CC_SAMPLE);
    await bloom.run(120);
    assert.match(bloom.text(), /STEP 1: LANE 1/);
    assert.equal(b.buttons.get(CC.KNOB1), 3, 'Sample held step knob LED is green');
    bloom.turn(KNOB(1), -4); // L1 steps 8 -> 6
    await bloom.run(40);
    assert.match(bloom.text(), /STP 6/);
    bloom.turn(KNOB(3), 2); // L1 rot 0 -> 1
    await bloom.run(40);
    assert.match(bloom.text(), /ROT 1/);
    bloom.turn(KNOB(7), -12); // L1 prob 100% -> 70%
    await bloom.run(40);
    assert.match(bloom.text(), /PRB 70%/);

    // Release Step 1 and toggle Sample off; global SEED is STILL #1
    bloom.step(0, false);
    bloom.button(CC_SAMPLE);
    bloom.button(CC.SHIFT);
    bloom.button(CC.MENU);
    await bloom.run(350);
    assert.match(bloom.text(), /SEED #1/, 'global seed untouched by step edit');
    bloom.button(CC.MENU, false);
    bloom.button(CC.SHIFT);

    await bloom.run(1600);
    const saved = JSON.parse(Object.entries(b.files).find(([k]) => k.includes('/set-'))[1]).mems[0];
    assert.equal(saved.strumSeed, 3, 'Step 1 saved seed #3');
    assert.equal(saved.loopChord, true, 'Step 1 saved loopChord true');
    assert.equal(saved.eucl[0].steps, 6, 'Step 1 saved L1 steps 6');
    assert.equal(saved.eucl[0].rot, 1, 'Step 1 saved L1 rot 1');
    assert.equal(saved.eucl[0].prob, 70, 'Step 1 saved L1 prob 70%');
});

