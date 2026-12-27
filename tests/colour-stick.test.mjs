import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom } from './harness.mjs';

// New layout:
// Row 4 (row 3): ADD9(0), ADD11(1), ADD13(2), #11(3), b9(4), #9(5), b13(6), +1(7)
// Row 3 (row 2): SUS2(0), SUS4(1), 6(2), MAJ7(3), 7(4), DIM(5), AUG(6), -1(7)
const bloom = await loadBloom({ settings: { mode: 0, bass: false, sound: 0 } });
const { b } = bloom;
const R_SUS4 = [2, 1], R_SIX = [2, 2], R_MAJ7 = [2, 3], R_SEVEN = [2, 4], R_ADD9 = [3, 0];
const sounding = () => {
    const on = new Map();
    for (const m of b.midi) on.set(m.note, m.on);
    return [...on].filter(([, v]) => v).map(([n]) => n % 12).sort((x, y) => x - y);
};

test('a colour tapped while holding a chord stays on it', async () => {
    bloom.pad(0, 0); await bloom.run(40);
    bloom.pad(...R_MAJ7); await bloom.run(30); bloom.pad(...R_MAJ7, false); await bloom.run(40);
    assert.deepEqual(sounding(), [0, 4, 7, 11], 'Cmaj7 after the Maj7 pad is let go');
    assert.match(bloom.text(), /Cmaj7/);
});

test('a new 7th replaces the last, and tapping one again takes it off', async () => {
    bloom.pad(...R_SEVEN); bloom.pad(...R_SEVEN, false); await bloom.run(30);
    assert.match(bloom.text(), /C7/);
    bloom.pad(...R_SEVEN); bloom.pad(...R_SEVEN, false); await bloom.run(30);
    bloom.pad(...R_ADD9); bloom.pad(...R_ADD9, false); await bloom.run(30);
    assert.match(bloom.text(), /Cadd9/);
});

test('letting go of the chord clears its colours', async () => {
    bloom.pad(0, 0, false); await bloom.run(40);
    bloom.pad(0, 0); await bloom.run(40);
    assert.deepEqual(sounding(), [0, 4, 7]);
    bloom.pad(0, 0, false); await bloom.run(200);
});

test('holding a colour before the chord still works as before', async () => {
    bloom.pad(...R_MAJ7); await bloom.run(20);
    bloom.pad(0, 3); await bloom.run(40);
    assert.match(bloom.text(), /Fmaj7/);
    bloom.pad(...R_MAJ7, false); await bloom.run(40);
    assert.doesNotMatch(bloom.text(), /Fmaj7/);
    bloom.pad(0, 3, false); await bloom.run(200);
    assert.deepEqual(bloom.hanging(), []);
});

test('row 2 modifier row stays lit as modifiers', async () => {
    assert.notEqual(bloom.padColor(2, 0), 0, 'modifier pads are lit');
    assert.notEqual(bloom.padColor(2, 3), 0, 'MAJ7 pad is lit');
});

test('changing the colour keeps the velocity the chord was played with', async () => {
    bloom.pad(0, 0, true, 40); await bloom.run(40);
    b.midi.length = 0;
    bloom.pad(...R_MAJ7); bloom.pad(...R_MAJ7, false); await bloom.run(40);
    const ons = b.midi.filter(m => m.on);
    assert.ok(ons.length);
    assert.ok(ons.every(m => m.vel === 40), 'replayed at 40: ' + ons.map(m => m.vel));
    bloom.pad(0, 0, false); await bloom.run(200);
});

test('in Hold a tapped colour replaces the last one instead of stacking', async () => {
    const hold = await loadBloom({ settings: { mode: 0, bass: false, sound: 2 } });
    const h = hold.b;
    const notes = () => { const on = new Map(); for (const m of h.midi) on.set(m.note, m.on); return [...on].filter(([, v]) => v).map(([n]) => n % 12).sort((x, y) => x - y); };
    hold.pad(0, 0); await hold.run(40); hold.pad(0, 0, false); await hold.run(40);
    hold.pad(...R_SEVEN); hold.pad(...R_SEVEN, false); await hold.run(40);
    assert.match(hold.text(), /C7/);
    hold.pad(...R_MAJ7); hold.pad(...R_MAJ7, false); await hold.run(40);
    assert.deepEqual(notes(), [0, 4, 7, 11], 'Cmaj7, not C7 + Maj7');
    hold.pad(...R_MAJ7); hold.pad(...R_MAJ7, false); await hold.run(40);
    assert.deepEqual(notes(), [0, 4, 7], 'tapping it again goes back to plain C');
});

test('colours combine one per group: a new 7th replaces the last, add9 and sus layer on', async () => {
    const g = await loadBloom({ settings: { mode: 0, bass: false, sound: 0 } });
    const notes = () => { const on = new Map(); for (const m of g.b.midi) on.set(m.note, m.on); return [...on].filter(([, v]) => v).map(([n]) => n % 12).sort((x, y) => x - y); };
    const tap = async ([r, c]) => { g.pad(r, c); g.pad(r, c, false); await g.run(40); };
    g.pad(0, 0); await g.run(40);
    await tap(R_SEVEN); await tap(R_MAJ7); await tap(R_SIX);
    assert.deepEqual(notes(), [0, 4, 7, 9], 'C6, not C7 + Maj7 + 6');
    await tap(R_SEVEN); await tap(R_ADD9);
    assert.deepEqual(notes(), [0, 2, 4, 7, 10], 'C9');
    await tap(R_SUS4);
    assert.deepEqual(notes(), [0, 2, 5, 7, 10], '9sus4');
    g.pad(0, 0, false); await g.run(200);

    g.pad(...R_SEVEN); g.pad(...R_MAJ7); await g.run(20);
    g.pad(0, 0); await g.run(40);
    assert.deepEqual(notes(), [0, 4, 7, 11], 'two 7th pads held at once: the newer one, Cmaj7');
    g.pad(0, 0, false); g.pad(...R_SEVEN, false); g.pad(...R_MAJ7, false); await g.run(200);
});
