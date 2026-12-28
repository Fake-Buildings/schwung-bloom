import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const bloom = await loadBloom({ tempo: 480, settings: { mode: 0, sound: 0 } });
const { b } = bloom;

test('Capture acts as a blue shift layer and Play toggles Move transport with no saved steps', async () => {
    bloom.button(CC.CAPTURE, true); bloom.button(CC.CAPTURE, false);
    await bloom.run(140);
    assert.equal(b.buttons.get(CC.CAPTURE), 15, 'Capture latched blue');
    assert.equal(b.midi.filter(m => m.on).length, 0, 'Capture no longer generates or previews chords');
    bloom.button(CC.MENU); await bloom.run(300);
    assert.match(bloom.text(), /CAPTURE \+ KNOBS/, 'Menu shows Capture knob layer');
    bloom.button(CC.MENU, false);
    bloom.button(CC.CAPTURE, true); bloom.button(CC.CAPTURE, false);
    await bloom.run(100);
    assert.equal(b.buttons.get(CC.CAPTURE), 120, 'Capture returns to white backlight');

    // Play still starts and stops Move's session even when zero steps are saved
    bloom.button(CC.PLAY); await bloom.run(250);
    assert.equal(b.move.playing, true);
    bloom.button(CC.PLAY); await bloom.run(250);
    assert.equal(b.move.playing, false);
    assert.deepEqual(bloom.hanging(), []);
});
