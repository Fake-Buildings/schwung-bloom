import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const KNOB = k => CC.KNOB1 + k - 1;
const shiftTurn = async (bloom, k, detents) => { bloom.button(CC.SHIFT); bloom.turn(KNOB(k), detents); bloom.button(CC.SHIFT, false); await bloom.run(50); };
const onsOf = b => b.midi.filter(m => m.on && m.note >= 48);

test('strum direction: up, down, and alternating', async () => {
    const bloom = await loadBloom({ key: 0, settings: { mode: 1, strumMs: 20, bass: false, sound: 0 } });
    const { b } = bloom;
    const strum = async () => { b.midi.length = 0; bloom.pad(0, 0); await bloom.run(120); bloom.pad(0, 0, false); await bloom.run(40); return onsOf(b).map(m => m.note); };
    const up = await strum();
    assert.deepEqual(up, [...up].sort((x, y) => x - y), 'up: low to high');
    bloom.turn(KNOB(3), 4); await bloom.run(50);
    const down = await strum();
    assert.deepEqual(down, [...up].reverse(), 'down: high to low');
    bloom.turn(KNOB(3), 4); await bloom.run(50);
    const a = await strum(), c = await strum();
    assert.notDeepEqual(a, c, 'alternate flips each strum');
});

test('swing makes arp steps long-short', async () => {
    const bloom = await loadBloom({ key: 0, tempo: 120, settings: { mode: 4, rate: 5, bass: false, sound: 0 } });
    const { b } = bloom;
    await shiftTurn(bloom, 2, 20);
    b.midi.length = 0;
    bloom.pad(0, 0); await bloom.run(1100); bloom.pad(0, 0, false); await bloom.run(40);
    const t = onsOf(b).map(m => m.t);
    const gaps = t.slice(1).map((x, i) => x - t[i]);
    assert.ok(gaps.length >= 3, 'some arp notes: ' + gaps);
    assert.ok(gaps[0] > gaps[1] * 1.6, 'long then short at 75%: ' + gaps);
});

test('harmony, voicing, and octaves shape live chord output independently', async () => {
    const bloom = await loadBloom({ key: 0, settings: { mode: 0, bass: false, sound: 0, smooth: false } });
    const { b } = bloom;
    const play = async () => {
        b.midi.length = 0; bloom.pad(0, 0); await bloom.run(40); bloom.pad(0, 0, false); await bloom.run(40);
        return onsOf(b).map(m => m.note).sort((x, y) => x - y);
    };
    const tertial = await play();
    // Shift + Knob 1 -> QUARTAL (index 1)
    await shiftTurn(bloom, 1, 4);
    const quartal = await play();
    assert.notDeepEqual(quartal, tertial, 'quartal harmony changes intervals');
    // Return to TERTIAL and test Octaves (Knob 4 -> 2 OCT)
    await shiftTurn(bloom, 1, -4);
    bloom.turn(KNOB(4), 4); await bloom.run(50);
    const twoOct = await play();
    assert.ok(twoOct.length > tertial.length, '2 OCT stacks additional octave');
    // Combine with Voicing (Knob 5 -> OPEN)
    bloom.turn(KNOB(5), 4); await bloom.run(50);
    const twoOctOpen = await play();
    assert.notDeepEqual(twoOctOpen, twoOct, 'voicing combines with octaves');
});
