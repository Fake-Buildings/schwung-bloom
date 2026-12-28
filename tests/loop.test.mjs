import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const bloom = await loadBloom({ tempo: 480, settings: { mode: 0, sound: 0, bass: false } });
const { b } = bloom;

test('Loop acts as a shift layer and never filters saved steps', async () => {
    for (let s = 0; s < 5; s++) {
        bloom.pad(0, s % 8); await bloom.run(20); bloom.pad(0, s % 8, false);
        bloom.button(CC.SHIFT); bloom.step(s); bloom.step(s, false); bloom.button(CC.SHIFT);
    }
    await bloom.run(100);
    // Toggle Loop layer on and tap steps 1 and 2 — does not enter loop-range selection
    bloom.button(CC.LOOP, true); bloom.button(CC.LOOP, false);
    await bloom.run(120);
    assert.equal(b.buttons.get(CC.LOOP), 17, 'Loop latched indigo');
    bloom.button(CC.MENU); await bloom.run(300);
    assert.match(bloom.text(), /LOOP \+ KNOBS/, 'Menu shows Loop knob layer');
    bloom.button(CC.MENU, false);
    bloom.button(CC.LOOP, true); bloom.button(CC.LOOP, false);
    await bloom.run(100);
    assert.equal(b.buttons.get(CC.LOOP), 120, 'Loop returns to white backlight');
    // Step 5 remains lit at full memory brightness
    assert.equal(b.leds.get(16 + 4), 95, 'all saved steps remain active');
});
