import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

/* Move 2.1.1: Schwung does not know the firmware, so it reports "playing" as 255 (unknown). */
const bloom = await loadBloom({ unknownTransport: true, tempo: 480, settings: { mode: 0, sound: 0 } });
const { b } = bloom;

test('an unknown "playing" is not taken for playing', async () => {
    await bloom.run(600);
    b.controls.length = 0; b.midi.length = 0;
    bloom.button(CC.PLAY); await bloom.run(300);
    assert.ok(b.controls.includes(85), 'pressed Move\'s Play');
    assert.equal(b.move.playing, true);
    assert.equal(b.midi.filter(m => m.on).length, 0, 'does not auto-play Bloom steps');
    bloom.button(CC.PLAY); await bloom.run(300);
    assert.equal(b.move.playing, false);
});

test('Move stopped on its own updates transport state cleanly', async () => {
    bloom.button(CC.PLAY); await bloom.run(300);
    assert.equal(b.move.playing, true);
    b.move.playing = false; await bloom.run(300);
    assert.equal(b.buttons.get(CC.PLAY), 0, 'Play LED turns off when Move stops');
});

test('without a clock reading, unknown means stopped', async () => {
    const fresh = await loadBloom({ unknownTransport: true, tempo: 480, settings: { mode: 0, sound: 0 } });
    fresh.b.move.clock = false;
    await fresh.run(600);
    fresh.b.controls.length = 0;
    fresh.button(CC.PLAY); await fresh.run(400);
    assert.ok(fresh.b.controls.includes(85), 'pressed Move\'s Play');
    assert.equal(fresh.b.move.playing, true, 'Play started Move rather than taking it as running');
});
