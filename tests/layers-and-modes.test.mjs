import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const CC_COPY = 60, CC_MUTE = 88, CC_SAMPLE = 118;
const KNOB_CCS = Array.from({ length: 8 }, (_, i) => CC.KNOB1 + i);

test('STRUM 2OCT is removed and legacy saved modes migrate cleanly', async () => {
    const oldStrum2 = await loadBloom({ settings: { arpUnified: true, mode: 2, sound: 0 } });
    assert.ok(!globalThis.__bloomStrum.options.modes.includes('STRUM 2OCT'));
    assert.equal(globalThis.__bloomStrum.get().mode, 1, 'old mode 2 (STRUM 2OCT) migrates to STRUM (1)');

    const oldArp = await loadBloom({ settings: { arpUnified: true, mode: 4, sound: 0 } });
    assert.equal(globalThis.__bloomStrum.get().mode, 3, 'old mode 4 (ARP) shifts down to 3');

    const oldEucl = await loadBloom({ settings: { arpUnified: true, mode: 8, sound: 0 } });
    assert.equal(globalThis.__bloomStrum.get().mode, 7, 'old mode 8 (EUCL METER) shifts down to 7');
});

test('Shift, Copy, Mute, and Sample toggle mutually exclusively and color button + knob LEDs', async () => {
    const bloom = await loadBloom({ settings: { mode: 0, sound: 0 } });
    const { b } = bloom;

    // Unshifted: all 8 knob LEDs white (120), shift buttons off (0)
    await bloom.run(120);
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 120, `unshifted knob CC ${cc} is white`);
    assert.equal(b.buttons.get(CC.SHIFT), 0);
    assert.equal(b.buttons.get(CC_COPY), 0);
    assert.equal(b.buttons.get(CC_MUTE), 0);
    assert.equal(b.buttons.get(CC_SAMPLE), 0);

    // Tap Shift and release: stays latched ON, Shift button & knobs 1-7 red (127), knob 8 off (0)
    bloom.button(CC.SHIFT, true);
    bloom.button(CC.SHIFT, false);
    await bloom.run(120);
    assert.equal(b.buttons.get(CC.SHIFT), 127, 'Shift stays lit after release');
    for (let i = 0; i < 7; i++) assert.equal(b.buttons.get(KNOB_CCS[i]), 127, `Shift knob ${i + 1} red`);
    assert.equal(b.buttons.get(KNOB_CCS[7]), 0, 'Shift unassigned knob 8 off');

    // Tap Copy: Shift turns off, Copy & knobs 1-3 blue (15), knobs 4-8 off (0)
    bloom.button(CC_COPY, true);
    bloom.button(CC_COPY, false);
    await bloom.run(120);
    assert.equal(b.buttons.get(CC.SHIFT), 0, 'Shift cleared when Copy pressed');
    assert.equal(b.buttons.get(CC_COPY), 15, 'Copy lit blue');
    for (let i = 0; i < 3; i++) assert.equal(b.buttons.get(KNOB_CCS[i]), 15, `Copy knob ${i + 1} blue`);
    for (let i = 3; i < 8; i++) assert.equal(b.buttons.get(KNOB_CCS[i]), 0, `Copy unassigned knob ${i + 1} off`);

    // Tap Mute: amber (4) on Mute and all 8 knobs
    bloom.button(CC_MUTE, true);
    bloom.button(CC_MUTE, false);
    await bloom.run(120);
    assert.equal(b.buttons.get(CC_COPY), 0);
    assert.equal(b.buttons.get(CC_MUTE), 4);
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 4, `Mute knob CC ${cc} amber`);

    // Tap Sample: green (3) on Sample and all 8 knobs
    bloom.button(CC_SAMPLE, true);
    bloom.button(CC_SAMPLE, false);
    await bloom.run(120);
    assert.equal(b.buttons.get(CC_MUTE), 0);
    assert.equal(b.buttons.get(CC_SAMPLE), 3);
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 3, `Sample knob CC ${cc} green`);

    // Tap Sample again: toggles off back to unshifted white
    bloom.button(CC_SAMPLE, true);
    bloom.button(CC_SAMPLE, false);
    await bloom.run(120);
    assert.equal(b.buttons.get(CC_SAMPLE), 0);
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 120, `back to white on CC ${cc}`);
});
