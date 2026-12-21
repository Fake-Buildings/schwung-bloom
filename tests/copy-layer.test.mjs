import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const CC_COPY = 60;
const KNOB = k => CC.KNOB1 + k - 1;
const copyTurn = async (bloom, k, detents) => {
    bloom.button(CC_COPY);
    bloom.turn(KNOB(k), detents);
    bloom.button(CC_COPY, false);
    await bloom.run(80);
};
const onsOf = b => b.midi.filter(m => m.on && m.note >= 48);

test('Menu + Copy shows the COPY + KNOBS map and knobs 4-8 are free', async () => {
    const bloom = await loadBloom({ settings: { mode: 1, bass: false, sound: 0 } });
    const { b } = bloom;
    bloom.button(CC.MENU);
    await bloom.run(350);
    bloom.button(CC_COPY);
    await bloom.run(50);
    assert.match(bloom.text(), /COPY \+ KNOBS/);
    assert.match(bloom.text(), /VEL OFF/);
    assert.match(bloom.text(), /REL OFF/);
    assert.match(bloom.text(), /GRAPH ON/);
    assert.match(bloom.text(), /SUB V\/X/);
    assert.match(bloom.text(), /SLS CYCLE/);
    bloom.button(CC.MENU, false);
    b.spoken.length = 0;
    bloom.turn(KNOB(6), 4);
    await bloom.run(50);
    assert.equal(b.spoken.length, 0, 'unassigned Copy + knob 6 stays silent');
    bloom.button(CC_COPY, false);
});

test('Velocity to strum speed scales span for HARD=FAST and SOFT=FAST', async () => {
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

    // HARD=FAST (Copy + knob 1 -> 1)
    await copyTurn(bloom, 1, 4);
    assert.ok(b.spoken.some(s => /HARD=FAST/.test(s)), b.spoken.slice(-2).join(' / '));
    const softSpan = await spanFor(25);
    const hardSpan = await spanFor(125);
    assert.ok(softSpan > hardSpan * 2.5, `soft=${softSpan}ms should be much slower than hard=${hardSpan}ms`);

    // SOFT=FAST (Copy + knob 1 -> 2)
    await copyTurn(bloom, 1, 4);
    assert.ok(b.spoken.some(s => /SOFT=FAST/.test(s)), b.spoken.slice(-2).join(' / '));
    const softFast = await spanFor(25);
    const hardSlow = await spanFor(125);
    assert.ok(hardSlow > softFast * 2.5, `hard=${hardSlow}ms should be much slower than soft=${softFast}ms`);
});

test('Release roll plays a softer reversed echo on release and leaves no hanging notes', async () => {
    const bloom = await loadBloom({ key: 0, settings: { mode: 1, strumMs: 25, bass: false, sound: 0, feel: 0 } });
    const { b } = bloom;

    // Enable REVERSE release roll via Copy + knob 2
    await copyTurn(bloom, 2, 4);
    assert.ok(b.spoken.some(s => /RELEASE ROLL, REVERSE/.test(s)), b.spoken.slice(-2).join(' / '));

    b.midi.length = 0;
    bloom.pad(0, 0, true, 100);
    await bloom.run(150);
    const attack = onsOf(b).map(m => m.note);
    assert.ok(attack.length >= 3);

    b.midi.length = 0;
    bloom.pad(0, 0, false);
    await bloom.run(500);
    const relOns = onsOf(b).map(m => m.note);
    assert.deepEqual(relOns, [...attack].reverse(), 'release roll reverses attack note order');
    assert.deepEqual(bloom.hanging(), [], 'release roll auto-releases cleanly');
});

test('Copy + knob 3 toggles STRUM GRAPH and Settings exposes all three new options', async () => {
    const bloom = await loadBloom({ settings: { mode: 1, bass: false, sound: 0 } });
    const { b } = bloom;
    await copyTurn(bloom, 3, 4);
    assert.ok(b.spoken.some(s => /STRUM GRAPH, OFF/.test(s)), b.spoken.slice(-2).join(' / '));
    await copyTurn(bloom, 3, 4);
    assert.ok(b.spoken.some(s => /STRUM GRAPH, ON/.test(s)), b.spoken.slice(-2).join(' / '));
    await bloom.run(1500);

    // Settings indices 8, 9, 10
    bloom.button(CC.MENU); bloom.button(CC.MENU, false);
    bloom.turn(CC.JOG, 10);
    await bloom.run(50);
    assert.match(bloom.text(), /VEL -> SPEED/);
    assert.match(bloom.text(), /RELEASE ROLL/);
    assert.match(bloom.text(), /STRUM GRAPH/);
});
