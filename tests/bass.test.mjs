import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const bloom = await loadBloom({ settings: { mode: 0, bass: true, chordCh: 3, bassCh: 3, sound: 0 } });
const { b } = bloom;
const bassSetting = dir => bloom.setting(3, dir);

test('bass on the chord track shows in Settings and can toggle OFF', async () => {
    bloom.button(CC.MENU); bloom.button(CC.MENU, false);
    bloom.turn(CC.JOG, 3);
    await bloom.run(20);
    assert.match(bloom.text(), /BASS ON/);
    assert.match(bloom.text(), /CHORD TRACK/);
    bloom.button(CC.JOG_CLICK); bloom.button(CC.JOG_CLICK, false);
    bloom.turn(CC.JOG, -1);
    await bloom.run(20);
    assert.match(bloom.text(), /OFF/);
    bloom.turn(CC.JOG, 1);
    await bloom.run(20);
    assert.match(bloom.text(), /CHORD TRACK/);
    bloom.button(CC.JOG_CLICK); bloom.button(CC.JOG_CLICK, false);
    bloom.button(CC.BACK); bloom.button(CC.BACK, false);
    await bloom.run(20);
});

test('picking an Auto bass track explains the setup and keeps bass audible', async () => {
    bassSetting(1); await bloom.run(10);
    assert.match(bloom.text(), /T1 NEEDS A CHANNEL/);
    assert.match(bloom.text(), /set MIDI In to 1/);
    b.midi.length = 0;
    bloom.pad(0, 0); await bloom.run(30); bloom.pad(0, 0, false); await bloom.run(30);
    assert.ok(b.midi.some(m => m.on && m.note < 48 && m.ch === 3), 'bass still plays, on the chord channel');
});
