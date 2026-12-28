import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const CC_COPY = 60, CC_MUTE = 88, CC_SAMPLE = 118, CC_CAPTURE = 52, CC_LOOP = 58, CC_DELETE = 119, CC_UNDO = 56;
const KNOB_CCS = Array.from({ length: 8 }, (_, i) => CC.KNOB1 + i);
const BACKLIT_CCS = [CC.SHIFT, CC_COPY, CC_MUTE, CC_SAMPLE, CC_CAPTURE, CC_LOOP, CC_DELETE, CC_UNDO];

test('STRUM 2OCT is removed and legacy saved modes migrate cleanly', async () => {
    await loadBloom({ settings: { arpUnified: true, mode: 2, sound: 0 } });
    assert.ok(!globalThis.__bloomStrum.options.modes.includes('STRUM 2OCT'));
    assert.equal(globalThis.__bloomStrum.get().mode, 1, 'old mode 2 (STRUM 2OCT) migrates to STRUM (1)');

    await loadBloom({ settings: { arpUnified: true, mode: 4, sound: 0 } });
    assert.equal(globalThis.__bloomStrum.get().mode, 3, 'old mode 4 (ARP) shifts down to 3');

    await loadBloom({ settings: { arpUnified: true, mode: 8, sound: 0 } });
    assert.equal(globalThis.__bloomStrum.get().mode, 7, 'old mode 8 (EUCL METER) shifts down to 7');
});

test('all 8 control buttons default to white and light ROYGBIV + Pink with matching knob LEDs', async () => {
    const bloom = await loadBloom({ settings: { mode: 0, sound: 0 } });
    const { b } = bloom;

    // Default state: all 8 control buttons backlit white (120), all 8 knob LEDs white (120)
    await bloom.run(180);
    for (const cc of BACKLIT_CCS) assert.equal(b.buttons.get(cc), 120, `idle button CC ${cc} is white`);
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 120, `unshifted knob CC ${cc} is white`);

    // 1. Shift -> Red (127), knobs 1-7 red, knob 8 off
    bloom.button(CC.SHIFT, true);
    bloom.button(CC.SHIFT, false);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC.SHIFT), 127, 'Shift lit red');
    for (let i = 0; i < 7; i++) assert.equal(b.buttons.get(KNOB_CCS[i]), 127, `Shift knob ${i + 1} red`);
    assert.equal(b.buttons.get(KNOB_CCS[7]), 0, 'Shift unassigned knob 8 off');

    // 2. Copy -> Orange (5), Shift back to white, knobs 1-3 orange, knobs 4-8 off
    bloom.button(CC_COPY, true);
    bloom.button(CC_COPY, false);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC.SHIFT), 120, 'Shift returns to white');
    assert.equal(b.buttons.get(CC_COPY), 5, 'Copy lit orange');
    for (let i = 0; i < 3; i++) assert.equal(b.buttons.get(KNOB_CCS[i]), 5, `Copy knob ${i + 1} orange`);
    for (let i = 3; i < 8; i++) assert.equal(b.buttons.get(KNOB_CCS[i]), 0, `Copy unassigned knob ${i + 1} off`);

    // 3. Mute -> Yellow (4) on Mute; all 8 knobs unassigned -> off (0)
    bloom.button(CC_MUTE, true);
    bloom.button(CC_MUTE, false);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC_COPY), 120);
    assert.equal(b.buttons.get(CC_MUTE), 4, 'Mute lit yellow');
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 0, `Mute unassigned knob CC ${cc} off`);

    // 4. Sample -> Green (3) on Sample and all 8 knobs
    bloom.button(CC_SAMPLE, true);
    bloom.button(CC_SAMPLE, false);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC_MUTE), 120);
    assert.equal(b.buttons.get(CC_SAMPLE), 3, 'Sample lit green');
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 3, `Sample knob CC ${cc} green`);

    // 5. Capture -> Blue (15) toggle layer (all 8 unassigned -> off)
    bloom.button(CC_CAPTURE, true);
    bloom.button(CC_CAPTURE, false);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC_SAMPLE), 120);
    assert.equal(b.buttons.get(CC_CAPTURE), 15, 'Capture stays latched blue');
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 0, `Capture unassigned knob CC ${cc} off`);

    // 6. Loop -> Indigo (17) toggle layer (all 8 unassigned -> off)
    bloom.button(CC_LOOP, true);
    bloom.button(CC_LOOP, false);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC_CAPTURE), 120);
    assert.equal(b.buttons.get(CC_LOOP), 17, 'Loop stays latched indigo');
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 0, `Loop unassigned knob CC ${cc} off`);

    // Tap Loop again: toggles off back to unshifted white
    bloom.button(CC_LOOP, true);
    bloom.button(CC_LOOP, false);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC_LOOP), 120);
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 120, `back to white on CC ${cc}`);

    // 7. Delete held -> Violet (19) on Delete and all 8 knobs, reverts to white on release
    bloom.button(CC_DELETE, true);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC_DELETE), 19, 'Delete lit violet while held');
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 19, `Delete knob CC ${cc} violet`);
    bloom.button(CC_DELETE, false);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC_DELETE), 120);
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 120);

    // 8. Undo held -> Pink (18) on Undo and all 8 knobs, reverts to white on release
    bloom.button(CC_UNDO, true);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC_UNDO), 18, 'Undo lit pink while held');
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 18, `Undo knob CC ${cc} pink`);
    bloom.button(CC_UNDO, false);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC_UNDO), 120);
    for (const cc of KNOB_CCS) assert.equal(b.buttons.get(cc), 120);
});

test('main wheel with nothing held changes inversion without altering saved steps', async () => {
    const bloom = await loadBloom({ settings: { mode: 0, bass: false, sound: 0 } });
    const { b } = bloom;

    // Save C major to step 1 and F major to step 2
    bloom.pad(0, 0); await bloom.run(20); bloom.pad(0, 0, false);
    bloom.button(CC.SHIFT);
    bloom.step(0); bloom.step(0, false);
    bloom.button(CC.SHIFT);
    bloom.pad(0, 3); await bloom.run(20); bloom.pad(0, 3, false);
    bloom.button(CC.SHIFT);
    bloom.step(1); bloom.step(1, false);
    bloom.button(CC.SHIFT);
    await bloom.run(1600);

    const before = JSON.parse(Object.entries(b.files).find(([k]) => k.includes('/set-'))[1]).mems.slice(0, 2);

    // Spin wheel with nothing held
    bloom.turn(CC.JOG, 1);
    await bloom.run(40);
    assert.match(bloom.text(), /INVERSION/, 'shows inversion toast instead of regenerating steps');
    assert.match(bloom.text(), /\+1/);

    await bloom.run(1600);
    const after = JSON.parse(Object.entries(b.files).find(([k]) => k.includes('/set-'))[1]).mems.slice(0, 2);
    assert.deepEqual(after.map(m => m.notes), before.map(m => m.notes), 'saved step notes unchanged');
    assert.deepEqual(after.map(m => m.name), before.map(m => m.name), 'saved step names unchanged');

    // Holding a step and turning the wheel still cycles variations of that snapshot
    bloom.step(0); await bloom.run(30);
    bloom.turn(CC.JOG, 1); await bloom.run(40);
    bloom.step(0, false); await bloom.run(1600);
    const varied = JSON.parse(Object.entries(b.files).find(([k]) => k.includes('/set-'))[1]).mems[0];
    assert.notDeepEqual(varied.notes, before[0].notes, 'held step still cycles voicing/variations');
});
