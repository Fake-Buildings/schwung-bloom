import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom } from './harness.mjs';

const sounding = b => {
    const on = new Map();
    for (const m of b.midi) on.set(m.note, m.on);
    return [...on].filter(([, v]) => v).map(([n]) => n % 12).sort((x, y) => x - y);
};

// New layout:
// Row 4 (row 3): ADD9(0), ADD11(1), ADD13(2), #11(3), b9(4), #9(5), b13(6), +1(7)
// Row 3 (row 2): SUS2(0), SUS4(1), 6(2), MAJ7(3), 7(4), DIM(5), AUG(6), -1(7)
test('all 8 row 2/3 tension and transpose modifiers transform chords accurately in C major', async () => {
    const bloom = await loadBloom({ key: 0, scale: 'Major', settings: { mode: 0, bass: false, sound: 0 } });
    const { b } = bloom;
    const tap = async (r, c) => { bloom.pad(r, c); bloom.pad(r, c, false); await bloom.run(35); };

    // Hold C major
    bloom.pad(0, 0); await bloom.run(35);
    assert.deepEqual(sounding(b), [0, 4, 7]);

    // Row 2 col 7: transpose down 1 semitone -> B
    await tap(2, 7);
    assert.deepEqual(sounding(b), [3, 6, 11]);
    assert.match(bloom.text(), /B/);

    // Row 3 col 7: transpose up 1 semitone (replaces -1) -> C#
    await tap(3, 7);
    assert.deepEqual(sounding(b), [1, 5, 8]);
    assert.match(bloom.text(), /C#/);
    await tap(3, 7); // untoggle -> back to C
    assert.deepEqual(sounding(b), [0, 4, 7]);

    // Row 3 col 4: b9 -> C(b9) [C, Db, E, G]
    await tap(3, 4);
    assert.deepEqual(sounding(b), [0, 1, 4, 7]);
    assert.match(bloom.text(), /C\(b9\)/);

    // Row 3 col 5: #9 (replaces b9) -> C(#9) [C, Eb, E, G]
    await tap(3, 5);
    assert.deepEqual(sounding(b), [0, 3, 4, 7]);
    assert.match(bloom.text(), /C\(#9\)/);
    await tap(3, 5); // untoggle -> back to C

    // Row 3 col 1: ADD11 -> C(add11) [C, E, F, G]
    await tap(3, 1);
    assert.deepEqual(sounding(b), [0, 4, 5, 7]);
    assert.match(bloom.text(), /C\(add11\)/);

    // Row 3 col 3: #11 (replaces ADD11) -> C(#11) [C, E, F#, G]
    await tap(3, 3);
    assert.deepEqual(sounding(b), [0, 4, 6, 7]);
    assert.match(bloom.text(), /C\(#11\)/);
    await tap(3, 3);

    // Row 3 col 2: ADD13 -> C(add13) [C, E, G, A]
    await tap(3, 2);
    assert.deepEqual(sounding(b), [0, 4, 7, 9]);
    assert.match(bloom.text(), /C\(add13\)/);

    // Row 3 col 6: b13 (replaces ADD13) -> C(b13) [C, E, G, Ab]
    await tap(3, 6);
    assert.deepEqual(sounding(b), [0, 4, 7, 8]);
    assert.match(bloom.text(), /C\(b13\)/);

    bloom.pad(0, 0, false); await bloom.run(120);
    assert.deepEqual(bloom.hanging(), []);
});

test('tensions combine across groups and with chord colours', async () => {
    const bloom = await loadBloom({ key: 0, scale: 'Major', settings: { mode: 0, bass: false, sound: 0 } });
    const { b } = bloom;
    const tap = async (r, c) => { bloom.pad(r, c); bloom.pad(r, c, false); await bloom.run(35); };

    bloom.pad(0, 0); await bloom.run(35);
    // 7 + b9 + b13 -> C7(b9,b13) [C, Db, E, G, Ab, Bb]
    await tap(2, 4); // 7
    await tap(3, 4); // b9
    await tap(3, 6); // b13
    assert.deepEqual(sounding(b), [0, 1, 4, 7, 8, 10]);
    assert.match(bloom.text(), /C7\(b9,b13\)/);

    // Add9 replaces b9
    await tap(3, 0); // ADD9
    assert.deepEqual(sounding(b), [0, 2, 4, 7, 8, 10]);
    assert.match(bloom.text(), /C9b13/);

    // Clear b13 & 7, add Maj7 + #11 -> Cmaj9#11 (with Add9)
    await tap(3, 6); // remove b13
    await tap(2, 3); // Maj7 (replaces 7)
    await tap(3, 3); // #11
    assert.deepEqual(sounding(b), [0, 2, 4, 6, 7, 11]);
    assert.match(bloom.text(), /Cmaj9#11/);

    // Combine with -1 transpose -> Bmaj9#11
    await tap(2, 7);
    assert.match(bloom.text(), /Bmaj9#11/);

    bloom.pad(0, 0, false); await bloom.run(120);
    assert.deepEqual(bloom.hanging(), []);
});

test('holding modifiers from both rows before pressing a chord combines them', async () => {
    const bloom = await loadBloom({ key: 0, scale: 'Major', settings: { mode: 0, bass: false, sound: 0 } });
    const { b } = bloom;

    // Hold +1 (row 3 col 7), #11 (row 3 col 3), and Maj7 (row 2 col 3), then press C -> C#maj7#11
    bloom.pad(3, 7);
    bloom.pad(3, 3);
    bloom.pad(2, 3);
    await bloom.run(20);
    bloom.pad(0, 0);
    await bloom.run(40);
    assert.deepEqual(sounding(b), [0, 1, 5, 7, 8]);
    assert.match(bloom.text(), /C#maj7#11/);

    bloom.pad(3, 7, false);
    await bloom.run(40);
    assert.match(bloom.text(), /Cmaj7#11/);

    bloom.pad(3, 3, false);
    await bloom.run(40);
    assert.match(bloom.text(), /Cmaj7/);

    bloom.pad(2, 3, false);
    await bloom.run(40);
    assert.deepEqual(sounding(b), [0, 4, 7]);

    bloom.pad(0, 0, false);
    await bloom.run(120);
    assert.deepEqual(bloom.hanging(), []);
});
