import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const CC_COPY = 60;
const CC_SAMPLE = 118;
const KNOB = k => CC.KNOB1 + k - 1;
const copyTurn = async (bloom, k, detents) => {
    bloom.button(CC_COPY);
    bloom.turn(KNOB(k), detents);
    bloom.button(CC_COPY);
    await bloom.run(80);
};
const onsOf = b => b.midi.filter(m => m.on && m.note >= 48);

test('Menu + Copy shows updated COPY + KNOBS map and knobs 4-8 are free', async () => {
    const bloom = await loadBloom({ settings: { mode: 1, bass: false, sound: 0 } });
    const { b } = bloom;
    bloom.button(CC.MENU);
    await bloom.run(350);
    bloom.button(CC_COPY);
    await bloom.run(50);
    assert.match(bloom.text(), /COPY \+ KNOBS/);
    assert.match(bloom.text(), /LOOP OFF/);
    assert.match(bloom.text(), /SUB V\/X/);
    assert.match(bloom.text(), /SLS CYCLE/);
    assert.doesNotMatch(bloom.text(), /VEL /);
    bloom.button(CC.MENU, false);
    b.spoken.length = 0;
    bloom.turn(KNOB(4), 4);
    bloom.turn(KNOB(8), 4);
    await bloom.run(50);
    assert.equal(b.spoken.length, 0, 'unassigned Copy knobs stay silent');
    bloom.button(CC_COPY);
});

test('Velocity to strum speed (Settings) scales span for HARD=FAST and SOFT=FAST', async () => {
    const bloom = await loadBloom({ key: 0, settings: { mode: 1, strumMs: 40, bass: false, sound: 0, feel: 0 } });
    const { b } = bloom;
    const spanFor = async vel => {
        b.midi.length = 0;
        bloom.pad(0, 0, true, vel);
        await bloom.run(400);
        bloom.pad(0, 0, false);
        await bloom.run(60);
        const t = onsOf(b).map(m => m.t);
        assert.ok(t.length >= 3, 'chord strummed at vel ' + vel);
        return t[t.length - 1] - t[0];
    };

    // HARD=FAST (Settings index 10 -> +1)
    bloom.setting(10, 1);
    await bloom.run(50);
    const softSpan = await spanFor(25);
    const hardSpan = await spanFor(125);
    assert.ok(softSpan > hardSpan * 2.5, `soft=${softSpan}ms should be much slower than hard=${hardSpan}ms`);

    // SOFT=FAST (Settings index 10 -> +1)
    bloom.setting(10, 1);
    await bloom.run(50);
    const softFast = await spanFor(25);
    const hardSlow = await spanFor(125);
    assert.ok(hardSlow > softFast * 2.5, `hard=${hardSlow}ms should be much slower than soft=${softFast}ms`);
});

test('Loop Chord toggles via Copy + Knob 1, retriggers held chords, and supports 5-8 bars', async () => {
    const bloom = await loadBloom({ tempo: 240, settings: { mode: 0, bass: false, sound: 0, beats: 1, gate: 0.5 } });
    const { b } = bloom;
    await copyTurn(bloom, 1, 4);
    assert.ok(b.spoken.some(s => /LOOP CHORD, ON/.test(s)), b.spoken.slice(-2).join(' / '));

    // At 240 BPM, 1 beat = 250ms; hold C for ~650ms -> should fire at least twice (initial + repeat)
    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(680);
    const ons = onsOf(b).filter(m => m.note % 12 === 0);
    assert.ok(ons.length >= 2, `expected looped chord retrigger (got ${ons.length} root ons)`);
    bloom.pad(0, 0, false);
    await bloom.run(60);
    assert.deepEqual(bloom.hanging(), [], 'no hanging notes on release');

    // Step length reaches 8 BARS (32 beats) on Shift + Knob 4
    bloom.button(CC.SHIFT);
    for (let i = 0; i < 14; i++) bloom.turn(KNOB(4), 4);
    bloom.button(CC.SHIFT);
    await bloom.run(60);
    assert.ok(b.spoken.some(s => /8 BARS/.test(s)), b.spoken.slice(-4).join(' / '));

    // Settings exposes VEL -> SPEED and LOOP CHORD, without RELEASE ROLL / STRUM GRAPH
    await bloom.run(1500);
    bloom.button(CC.MENU); bloom.button(CC.MENU, false);
    bloom.turn(CC.JOG, 11);
    await bloom.run(50);
    assert.match(bloom.text(), /VEL -> SPEED/);
    assert.match(bloom.text(), /LOOP CHORD/);
    assert.doesNotMatch(bloom.text(), /RELEASE ROLL/);
    assert.doesNotMatch(bloom.text(), /STRUM GRAPH/);
});

test('Mute is freed while Mute + Track still mutes, and Sample opens the per-lane Euclidean editor', async () => {
    const CC_MUTE = 88, CC_TRACK1 = 43;
    const bloom = await loadBloom({ settings: { mode: 0, bass: false, sound: 0 } });
    const { b } = bloom;

    bloom.button(CC.MENU);
    await bloom.run(350);
    bloom.button(CC_MUTE);
    await bloom.run(50);
    assert.match(bloom.text(), /MUTE \+ KNOBS/);
    assert.doesNotMatch(bloom.text(), /L1 STP/);
    assert.match(bloom.text(), /---/);
    bloom.button(CC_SAMPLE);
    await bloom.run(50);
    assert.match(bloom.text(), /SAMPLE: LANE 1/);
    assert.match(bloom.text(), /STP 8/);
    assert.match(bloom.text(), /EV 3\/8/);
    assert.match(bloom.text(), /ROT 0/);
    assert.match(bloom.text(), /TM 1X/);
    assert.match(bloom.text(), /DIR UP/);
    assert.match(bloom.text(), /VOICE/);
    assert.match(bloom.text(), /PRB 100%/);
    assert.match(bloom.text(), /SWG OFF/);
    bloom.button(CC.MENU, false);
    b.spoken.length = 0;
    bloom.turn(KNOB(3), 2);
    await bloom.run(50);
    assert.ok(b.spoken.some(s => /L1 ROTATE, ROT 1/.test(s)), b.spoken.slice(-2).join(' / '));
    bloom.button(CC_SAMPLE);

    // Mute + Track 1 still sends track mute combo to Move
    b.controls.length = 0;
    bloom.button(CC_MUTE);
    bloom.button(CC_TRACK1);
    bloom.button(CC_TRACK1, false);
    bloom.button(CC_MUTE);
    await bloom.run(100);
    assert.ok(b.controls.includes(CC_TRACK1), 'Mute + T1 pressed Track 1');
});

test('unified ARP mode uses direction, curve, ramp, and migrates old saved mode indices', async () => {
    const bloom = await loadBloom({ tempo: 240, settings: { mode: 5, rate: 7, bass: false, sound: 0 } });
    const { b } = bloom;
    // Old mode 5 (ARP UP/DN) migrated to unified ARP (4)
    assert.match(bloom.text(), /ARP /);

    // Hold C major in ARP mode with UP-DN direction (3)
    bloom.turn(KNOB(3), 12); // -> UP-DN (dir 3)
    await bloom.run(50);
    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(550);
    bloom.pad(0, 0, false);
    await bloom.run(60);
    const seq = onsOf(b).map(m => m.note % 12);
    assert.ok(seq.length >= 4, 'arp played sequence: ' + seq);
    assert.deepEqual(bloom.hanging(), [], 'no hanging arp notes');
});
